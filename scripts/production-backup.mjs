import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import crypto from 'node:crypto';
import dotenv from 'dotenv';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// Local recovery-target credentials stay in an ignored file; Vercel env run values take precedence.
dotenv.config({ path: path.join(root, '.env.recovery.local') });
const mode = process.argv[2] || 'backup';
const sourceRef = process.env.CENTERPRO_RELEASE_PROJECT_REF;
const sourceDbUrl = process.env.CENTERPRO_RELEASE_DATABASE_URL;
const sourceApiUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const sourceServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const cli = process.env.SUPABASE_CLI || 'supabase';
const backupRoot = path.join(root, 'backups', 'production');

function need(value, name) {
  if (!value) throw new Error('Missing required environment variable: ' + name);
}

function createDumpArgs(databaseUrl, outputPath, extraFlags = []) {
  need(databaseUrl, 'database URL');
  need(outputPath, 'dump output path');
  return ['db', 'dump', '--db-url', databaseUrl, ...extraFlags, '-f', outputPath];
}

function run(command, args) {
  const result = spawnSync(command, args, { cwd: root, stdio: 'inherit' });
  if (result.error) throw new Error('Could not start command ' + command + ': ' + result.error.message);
  if (result.status !== 0) throw new Error('Command failed: ' + command + ' (exit code ' + result.status + '). Arguments are hidden to avoid exposing credentials.');
}

function sha(file) {
  return crypto.createHash('sha256').update(readFileSync(file)).digest('hex');
}

function assertProjectUrl(apiUrl, expectedRef, envName) {
  need(apiUrl, envName);
  need(expectedRef, 'expected project ref');
  const parsed = new URL(apiUrl);
  if (parsed.protocol !== 'https:' || parsed.hostname.toLowerCase() !== expectedRef + '.supabase.co') {
    throw new Error(envName + ' must be the HTTPS Supabase URL for project ' + expectedRef);
  }
  return parsed.origin;
}

function assertInside(parent, candidate, allowParent = false) {
  const relative = path.relative(path.resolve(parent), path.resolve(candidate));
  if ((!allowParent && relative === '') || relative.startsWith('..' + path.sep) || relative === '..' || path.isAbsolute(relative)) {
    throw new Error('Path is outside the allowed backup directory');
  }
  return path.resolve(candidate);
}

function resolveBackupFolder(value) {
  need(value, 'backup folder argument');
  return assertInside(backupRoot, path.resolve(root, value));
}

function safeObjectSegments(key) {
  if (typeof key !== 'string' || !key || key.includes('\0')) throw new Error('Invalid Storage object key');
  const segments = key.split('/');
  if (segments.some(segment => !segment || segment === '.' || segment === '..' || segment.includes('\\') || /[\u0000-\u001f\u007f]/.test(segment))) {
    throw new Error('Unsafe Storage object key: ' + key);
  }
  return segments;
}

function encodePathSegment(value) {
  return Buffer.from(value, 'utf8').toString('hex');
}

function objectFilePath(storageRoot, bucket, key) {
  const file = path.resolve(
    storageRoot,
    encodePathSegment(bucket),
    ...safeObjectSegments(key).map(encodePathSegment)
  );
  return assertInside(storageRoot, file);
}

function apiClient(apiUrl, serviceKey) {
  const base = apiUrl.replace(/\/+$/, '') + '/storage/v1';
  return async function api(pathname, init = {}) {
    const response = await fetch(base + pathname, {
      ...init,
      headers: {
        Authorization: 'Bearer ' + serviceKey,
        apikey: serviceKey,
        ...(init.headers || {})
      }
    });
    if (!response.ok) {
      const detail = (await response.text()).slice(0, 300);
      throw new Error('Storage API ' + response.status + ' for ' + pathname + (detail ? ': ' + detail : ''));
    }
    return response;
  };
}

async function downloadObjects(api, bucket, prefix, storageRoot, manifest) {
  let offset = 0;
  while (true) {
    const response = await api('/object/list/' + encodeURIComponent(bucket), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ prefix, limit: 100, offset, sortBy: { column: 'name', order: 'asc' } })
    });
    const entries = await response.json();
    if (!Array.isArray(entries)) throw new Error('Unexpected Storage list response for bucket ' + bucket);
    if (!entries.length) break;
    for (const entry of entries) {
      const key = prefix ? prefix + '/' + entry.name : entry.name;
      safeObjectSegments(key);
      if (!entry.id && !entry.metadata) {
        await downloadObjects(api, bucket, key, storageRoot, manifest);
        continue;
      }
      const file = objectFilePath(storageRoot, bucket, key);
      mkdirSync(path.dirname(file), { recursive: true });
      const object = await api('/object/' + encodeURIComponent(bucket) + '/' + key.split('/').map(encodeURIComponent).join('/'));
      const bytes = Buffer.from(await object.arrayBuffer());
      writeFileSync(file, bytes, { mode: 0o600 });
      manifest.objects.push({
        bucket,
        key,
        file: path.relative(storageRoot, file).split(path.sep).join('/'),
        bytes: bytes.length,
        content_type: entry.metadata && entry.metadata.mimetype ? entry.metadata.mimetype : 'application/octet-stream',
        sha256: crypto.createHash('sha256').update(bytes).digest('hex')
      });
    }
    offset += entries.length;
    if (entries.length < 100) break;
  }
}

async function backup() {
  need(sourceRef, 'CENTERPRO_RELEASE_PROJECT_REF');
  need(sourceDbUrl, 'CENTERPRO_RELEASE_DATABASE_URL');
  validateDatabaseUrl(sourceDbUrl, sourceRef, 'CENTERPRO_RELEASE_DATABASE_URL');
  const apiUrl = assertProjectUrl(sourceApiUrl, sourceRef, 'NEXT_PUBLIC_SUPABASE_URL');
  need(sourceServiceKey, 'SUPABASE_SERVICE_ROLE_KEY');
  const api = apiClient(apiUrl, sourceServiceKey);

  // Backup files contain customer data; keep newly created files owner-readable only on POSIX systems.
  process.umask(0o077);
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const out = path.join(backupRoot, stamp);
  const db = path.join(out, 'database');
  const storage = path.join(out, 'storage');
  mkdirSync(db, { recursive: true, mode: 0o700 });
  mkdirSync(storage, { recursive: true, mode: 0o700 });

  // Supabase CLI excludes managed schemas (including auth and storage) and extension-owned objects.
  run(cli, createDumpArgs(sourceDbUrl, path.join(db, 'roles.sql'), ['--role-only']));
  run(cli, createDumpArgs(sourceDbUrl, path.join(db, 'schema.sql')));
  run(cli, createDumpArgs(sourceDbUrl, path.join(db, 'data.sql'), ['--data-only', '--use-copy']));

  const buckets = await (await api('/bucket')).json();
  const manifest = {
    version: 2,
    project_ref: sourceRef,
    created_at: new Date().toISOString(),
    buckets: buckets.map(bucket => ({
      id: bucket.id,
      name: bucket.name,
      public: bucket.public,
      file_size_limit: bucket.file_size_limit ?? null,
      allowed_mime_types: bucket.allowed_mime_types ?? null
    })),
    objects: []
  };
  for (const bucket of buckets) await downloadObjects(api, bucket.name, '', storage, manifest);

  writeFileSync(path.join(out, 'manifest.json'), JSON.stringify(manifest, null, 2), { mode: 0o600 });
  const checksums = {};
  for (const folder of [db, storage]) {
    for (const file of walk(folder)) checksums[path.relative(out, file).split(path.sep).join('/')] = sha(file);
  }
  writeFileSync(path.join(out, 'SHA256SUMS.json'), JSON.stringify(checksums, null, 2), { mode: 0o600 });
  console.log('Backup complete: ' + path.relative(root, out));
  console.log('Database dumps: schema, data, roles. Storage objects: ' + manifest.objects.length + '. Buckets: ' + buckets.length + '.');
}

function walk(dir) {
  return readdirSync(dir).flatMap(name => {
    const file = path.join(dir, name);
    return statSync(file).isDirectory() ? walk(file) : [file];
  });
}

function assertStorageManifestComplete(storageRoot, manifest) {
  const knownBuckets = new Set(manifest.buckets.map(bucket => bucket.name));
  const listedFiles = new Set();
  for (const object of manifest.objects) {
    if (!knownBuckets.has(object.bucket)) {
      throw new Error('Manifest object references an unknown bucket: ' + object.bucket);
    }
    const file = objectFilePath(storageRoot, object.bucket, object.key);
    const relative = path.relative(storageRoot, file).split(path.sep).join('/');
    if (object.file !== relative) {
      throw new Error('Storage object path does not match its manifest key: ' + object.bucket + '/' + object.key);
    }
    if (listedFiles.has(relative)) {
      throw new Error('Duplicate Storage object in manifest: ' + object.bucket + '/' + object.key);
    }
    listedFiles.add(relative);
  }

  const actualFiles = new Set(walk(storageRoot).map(file =>
    path.relative(storageRoot, file).split(path.sep).join('/')
  ));
  for (const actual of actualFiles) {
    if (!listedFiles.has(actual)) throw new Error('Storage file is missing from manifest: ' + actual);
  }
  for (const listed of listedFiles) {
    if (!actualFiles.has(listed)) throw new Error('Manifest Storage file is missing: ' + listed);
  }
}

function assertEmptyTargetOutput(output) {
  if (typeof output !== 'string' || output.trim() !== 'empty') {
    throw new Error('Recovery target public schema is not empty. Restore cancelled before database changes.');
  }
}

function assertTargetPublicSchemaEmpty(databaseUrl) {
  const query = `SELECT CASE WHEN EXISTS (
    SELECT 1
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public'
      AND c.relkind IN ('r', 'p', 'v', 'm', 'S', 'f')
      AND NOT EXISTS (
        SELECT 1
        FROM pg_depend d
        WHERE d.classid = 'pg_class'::regclass
          AND d.objid = c.oid
          AND d.deptype = 'e'
      )
  ) THEN 'occupied' ELSE 'empty' END;`;
  const result = spawnSync('psql', [
    databaseUrl,
    '-X',
    '-A',
    '-t',
    '-v', 'ON_ERROR_STOP=1',
    '-c', query
  ], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] });
  if (result.error) throw new Error('Could not start psql recovery preflight: ' + result.error.message);
  if (result.status !== 0) {
    throw new Error('Recovery target preflight failed (psql exit code ' + result.status + '). Restore was not attempted.');
  }
  assertEmptyTargetOutput(result.stdout);
}

function readAndVerifyBackup(folder, expectedSourceRef) {
  const manifestPath = path.join(folder, 'manifest.json');
  const sumsPath = path.join(folder, 'SHA256SUMS.json');
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
  const sums = JSON.parse(readFileSync(sumsPath, 'utf8'));
  if (manifest.version !== 2 || typeof manifest.project_ref !== 'string' || !manifest.project_ref) {
    throw new Error('Unsupported or invalid backup manifest');
  }
  if (expectedSourceRef && manifest.project_ref !== expectedSourceRef) {
    throw new Error('Backup manifest does not match CENTERPRO_RELEASE_PROJECT_REF');
  }
  if (!Array.isArray(manifest.buckets) || !Array.isArray(manifest.objects)) {
    throw new Error('Backup manifest is missing bucket/object lists');
  }
  const expectedFiles = new Set(Object.keys(sums));
  for (const [relative, expected] of Object.entries(sums)) {
    const file = assertInside(folder, path.resolve(folder, relative));
    if (!statSync(file).isFile() || sha(file) !== expected) {
      throw new Error('Backup checksum failed: ' + relative);
    }
  }
  const actualFiles = [path.join(folder, 'database'), path.join(folder, 'storage')]
    .flatMap(directory => walk(directory))
    .map(file => path.relative(folder, file).split(path.sep).join('/'));
  for (const actual of actualFiles) {
    if (!expectedFiles.has(actual)) throw new Error('Backup contains an unchecksummed file: ' + actual);
  }
  for (const expected of expectedFiles) {
    if (!actualFiles.includes(expected)) throw new Error('Backup file is missing: ' + expected);
  }
  const storageRoot = path.join(folder, 'storage');
  assertStorageManifestComplete(storageRoot, manifest);
  for (const object of manifest.objects) {
    const file = objectFilePath(storageRoot, object.bucket, object.key);
    if (!statSync(file).isFile() || sha(file) !== object.sha256 || statSync(file).size !== object.bytes) {
      throw new Error('Storage object verification failed: ' + object.bucket + '/' + object.key);
    }
  }
  for (const required of ['database/roles.sql', 'database/schema.sql', 'database/data.sql']) {
    if (!Object.hasOwn(sums, required)) throw new Error('Backup is missing required file: ' + required);
  }
  return { manifest, sums };
}

function assertRestoreTarget(manifest, targetRef, confirmation) {
  need(targetRef, 'CENTERPRO_RESTORE_TARGET_REF');
  need(confirmation, 'CENTERPRO_RESTORE_CONFIRM');
  if (targetRef !== confirmation) throw new Error('Restore confirmation must exactly match the recovery project ref');
  if (targetRef === manifest.project_ref) {
    throw new Error('Restore target must be a separate recovery project, not the source/production project');
  }
}

function validateDatabaseUrl(databaseUrl, targetRef, envName = 'CENTERPRO_RESTORE_DATABASE_URL') {
  need(databaseUrl, envName);
  const parsed = new URL(databaseUrl);
  const host = parsed.hostname.toLowerCase();
  const hostMatches = host === 'db.' + targetRef + '.supabase.co' || host === 'db.' + targetRef + '.supabase.com';
  const poolerHostMatches = host.endsWith('.pooler.supabase.com');
  const userMatches = decodeURIComponent(parsed.username) === 'postgres.' + targetRef;
  if (!['postgres:', 'postgresql:'].includes(parsed.protocol) || (!hostMatches && !(poolerHostMatches && userMatches))) {
    throw new Error(envName + ' must identify project ' + targetRef + ' (direct DB host or project-scoped pooler username)');
  }
}

async function restore() {
  const folder = resolveBackupFolder(process.argv[3]);
  const verified = readAndVerifyBackup(folder);
  const manifest = verified.manifest;

  const targetRef = process.env.CENTERPRO_RESTORE_TARGET_REF;
  assertRestoreTarget(manifest, targetRef, process.env.CENTERPRO_RESTORE_CONFIRM);
  const targetDbUrl = process.env.CENTERPRO_RESTORE_DATABASE_URL;
  validateDatabaseUrl(targetDbUrl, targetRef);
  const targetApiUrl = assertProjectUrl(process.env.CENTERPRO_RESTORE_SUPABASE_URL, targetRef, 'CENTERPRO_RESTORE_SUPABASE_URL');
  const targetServiceKey = process.env.CENTERPRO_RESTORE_SERVICE_ROLE_KEY;
  need(targetServiceKey, 'CENTERPRO_RESTORE_SERVICE_ROLE_KEY');
  const api = apiClient(targetApiUrl, targetServiceKey);

  console.error('Checking that the selected recovery project has an empty public schema...');
  assertTargetPublicSchemaEmpty(targetDbUrl);
  console.error('WARNING: this will write database objects and Storage files to the selected recovery project.');
  run('psql', [
    targetDbUrl,
    '--single-transaction',
    '--variable', 'ON_ERROR_STOP=1',
    '--file', path.join(folder, 'database', 'roles.sql'),
    '--command', 'ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM anon, authenticated;',
    '--file', path.join(folder, 'database', 'schema.sql'),
    '--command', 'SET session_replication_role = replica',
    '--file', path.join(folder, 'database', 'data.sql')
  ]);

  for (const bucket of manifest.buckets) {
    const settings = {
      name: bucket.name,
      public: bucket.public,
      fileSizeLimit: bucket.file_size_limit,
      allowedMimeTypes: bucket.allowed_mime_types
    };
    try {
      await api('/bucket', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(settings)
      });
    } catch (error) {
      if (!String(error.message).includes('Storage API 409')) throw error;
      await api('/bucket/' + encodeURIComponent(bucket.id), {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          public: bucket.public,
          fileSizeLimit: bucket.file_size_limit,
          allowedMimeTypes: bucket.allowed_mime_types
        })
      });
    }
  }

  for (const object of manifest.objects) {
    const file = objectFilePath(path.join(folder, 'storage'), object.bucket, object.key);
    const bytes = readFileSync(file);
    if (crypto.createHash('sha256').update(bytes).digest('hex') !== object.sha256) {
      throw new Error('Storage checksum failed: ' + object.bucket + '/' + object.key);
    }
    await api('/object/' + encodeURIComponent(object.bucket) + '/' + object.key.split('/').map(encodeURIComponent).join('/'), {
      method: 'POST',
      headers: {
        'x-upsert': 'true',
        'Content-Type': object.content_type || 'application/octet-stream'
      },
      body: bytes
    });
  }
  console.log('Restore uploaded ' + manifest.objects.length + ' objects. Verify DB, Storage policies, Auth settings, extensions and application flows before switching traffic.');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (mode === 'backup') backup().catch(error => { console.error(error.message); process.exitCode = 1; });
  else if (mode === 'verify') {
    try {
      const folder = resolveBackupFolder(process.argv[3]);
      const result = readAndVerifyBackup(folder, sourceRef);
      console.log('Verified ' + Object.keys(result.sums).length + ' files and ' + result.manifest.objects.length + ' Storage objects.');
    } catch (error) {
      console.error(error.message);
      process.exitCode = 1;
    }
  } else if (mode === 'restore') restore().catch(error => { console.error(error.message); process.exitCode = 1; });
  else {
    console.error('Usage: node scripts/production-backup.mjs backup|verify|restore [backup-folder]');
    process.exitCode = 2;
  }
}

export { assertProjectUrl, assertInside, resolveBackupFolder, safeObjectSegments, objectFilePath, assertRestoreTarget, validateDatabaseUrl, createDumpArgs, assertStorageManifestComplete, assertEmptyTargetOutput };
