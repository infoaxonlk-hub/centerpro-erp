import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import crypto from 'node:crypto';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const mode = process.argv[2] || 'backup';
const ref = process.env.CENTERPRO_RELEASE_PROJECT_REF;
const dbUrl = process.env.CENTERPRO_RELEASE_DATABASE_URL;
const apiUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const cli = process.env.SUPABASE_CLI || 'supabase';

function need(value, name) { if (!value) throw new Error(`Missing required environment variable: ${name}`); }
function run(command, args) {
  const result = spawnSync(command, args, { cwd: root, stdio: 'inherit', shell: process.platform === 'win32' && command === 'npx' });
  if (result.status !== 0) throw new Error(`Command failed: ${command} ${args.join(' ')}`);
}
function safeName(value) { return value.replace(/[^a-zA-Z0-9_-]/g, '_'); }
function sha(file) { return crypto.createHash('sha256').update(readFileSync(file)).digest('hex'); }
async function api(pathname, init = {}) {
  const response = await fetch(`${apiUrl}/storage/v1${pathname}`, { ...init, headers: { Authorization: `Bearer ${serviceKey}`, apikey: serviceKey, ...(init.headers || {}) } });
  if (!response.ok) throw new Error(`Storage API ${response.status}: ${pathname}`);
  return response;
}
async function downloadObjects(bucket, prefix, destination, manifest) {
  let offset = 0;
  while (true) {
    const response = await api(`/object/list/${encodeURIComponent(bucket)}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ prefix, limit: 100, offset, sortBy: { column: 'name', order: 'asc' } }) });
    const entries = await response.json();
    if (!entries.length) break;
    for (const entry of entries) {
      const key = prefix ? `${prefix}/${entry.name}` : entry.name;
      if (!entry.id && !entry.metadata) { await downloadObjects(bucket, key, destination, manifest); continue; }
      const file = path.join(destination, safeName(bucket), ...key.split('/'));
      mkdirSync(path.dirname(file), { recursive: true });
      const object = await api(`/object/${encodeURIComponent(bucket)}/${key.split('/').map(encodeURIComponent).join('/')}`);
      const bytes = Buffer.from(await object.arrayBuffer());
      writeFileSync(file, bytes);
      manifest.objects.push({ bucket, key, file: path.relative(destination, file).replaceAll('\\\\', '/'), bytes: bytes.length, sha256: crypto.createHash('sha256').update(bytes).digest('hex') });
    }
    offset += entries.length;
    if (entries.length < 100) break;
  }
}
async function backup() {
  need(ref, 'CENTERPRO_RELEASE_PROJECT_REF'); need(dbUrl, 'CENTERPRO_RELEASE_DATABASE_URL');
  need(apiUrl, 'NEXT_PUBLIC_SUPABASE_URL'); need(serviceKey, 'SUPABASE_SERVICE_ROLE_KEY');
  if (!new URL(apiUrl).hostname.startsWith(ref)) throw new Error('Supabase URL does not match expected project ref');
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const out = path.join(root, 'backups', 'production', stamp);
  const db = path.join(out, 'database'); const storage = path.join(out, 'storage');
  mkdirSync(db, { recursive: true }); mkdirSync(storage, { recursive: true });
  // CLI db dump excludes Supabase-managed schemas; schema + data + custom roles are exported separately.
  run(cli, ['db','dump',`--db-url=${dbUrl}`,'--role-only','-f',path.join(db,'roles.sql')]);
  run(cli, ['db','dump',`--db-url=${dbUrl}`,'-f',path.join(db,'schema.sql')]);
  run(cli, ['db','dump',`--db-url=${dbUrl}`,'--data-only','--use-copy','-f',path.join(db,'data.sql')]);
  const buckets = await (await api('/bucket')).json();
  const manifest = { version: 1, project_ref: ref, created_at: new Date().toISOString(), buckets: buckets.map(b => ({ id: b.id, name: b.name, public: b.public })), objects: [] };
  for (const bucket of buckets) await downloadObjects(bucket.name, '', storage, manifest);
  writeFileSync(path.join(out,'manifest.json'), JSON.stringify(manifest, null, 2));
  const checksums = {};
  for (const folder of [db, storage]) for (const file of walk(folder)) checksums[path.relative(out,file).replaceAll('\\\\','/')] = sha(file);
  writeFileSync(path.join(out,'SHA256SUMS.json'), JSON.stringify(checksums, null, 2));
  console.log(`Backup complete: ${path.relative(root,out)}`);
  console.log(`Database dumps: schema, data, roles. Storage objects: ${manifest.objects.length}. Buckets: ${buckets.length}.`);
}
function walk(dir) { return readdirSync(dir).flatMap(name => { const file=path.join(dir,name); return statSync(file).isDirectory() ? walk(file) : [file]; }); }
function verifyBackup(folder) {
  const manifest = JSON.parse(readFileSync(path.join(folder,'manifest.json'),'utf8'));
  const sums = JSON.parse(readFileSync(path.join(folder,'SHA256SUMS.json'),'utf8'));
  if (manifest.version !== 1 || manifest.project_ref !== ref) throw new Error('Backup manifest/project mismatch');
  for (const [relative, expected] of Object.entries(sums)) {
    const file = path.join(folder, relative);
    if (!statSync(file).isFile() || sha(file) !== expected) throw new Error(`Backup checksum failed: ${relative}`);
  }
  return manifest;
}
async function restore() {
  need(ref, 'CENTERPRO_RELEASE_PROJECT_REF'); need(dbUrl, 'CENTERPRO_RELEASE_DATABASE_URL');
  need(apiUrl, 'NEXT_PUBLIC_SUPABASE_URL'); need(serviceKey, 'SUPABASE_SERVICE_ROLE_KEY');
  const folder = path.resolve(root, process.argv[3] || '');
  if (!process.argv[3] || !folder.startsWith(path.join(root,'backups','production') + path.sep)) throw new Error('Pass a backup folder under backups/production');
  const manifest = verifyBackup(folder);
  console.error('WARNING: database restore is destructive. It is intended for a separate/empty recovery project, not routine rollback on the live production database.');
  if (process.env.CENTERPRO_RESTORE_TARGET_REF !== ref || process.env.CENTERPRO_RESTORE_CONFIRM !== ref) throw new Error('Set CENTERPRO_RESTORE_TARGET_REF and CENTERPRO_RESTORE_CONFIRM to the exact target project ref after verifying the recovery target.');
  run('psql', [dbUrl,'-v','ON_ERROR_STOP=1','-f',path.join(folder,'database','roles.sql')]);
  run('psql', [dbUrl,'-v','ON_ERROR_STOP=1','-f',path.join(folder,'database','schema.sql')]);
  run('psql', [dbUrl,'-v','ON_ERROR_STOP=1','-f',path.join(folder,'database','data.sql')]);
  // Storage is excluded from Supabase CLI database dumps; recreate bucket definitions first.
  for (const bucket of manifest.buckets) {
    const created = await fetch(`${apiUrl}/storage/v1/bucket`, { method:'POST', headers:{ Authorization:`Bearer ${serviceKey}`, apikey:serviceKey, 'Content-Type':'application/json' }, body:JSON.stringify({ id:bucket.id, name:bucket.name, public:bucket.public }) });
    if (!created.ok && created.status !== 409) throw new Error(`Could not recreate storage bucket ${bucket.name}: ${created.status}`);
  }
  for (const object of manifest.objects) {
    const file = path.join(folder,'storage',safeName(object.bucket),...object.key.split('/'));
    const bytes = readFileSync(file);
    if (crypto.createHash('sha256').update(bytes).digest('hex') !== object.sha256) throw new Error(`Storage checksum failed: ${object.key}`);
    const response = await fetch(`${apiUrl}/storage/v1/object/${encodeURIComponent(object.bucket)}/${object.key.split('/').map(encodeURIComponent).join('/')}`, { method:'POST', headers:{ Authorization:`Bearer ${serviceKey}`, apikey:serviceKey, 'x-upsert':'true', 'Content-Type':'application/octet-stream' }, body:bytes });
    if (!response.ok) throw new Error(`Storage restore failed for ${object.bucket}/${object.key}: ${response.status}`);
  }
  console.log(`Restore uploaded ${manifest.objects.length} objects. Verify DB, bucket settings, policies, and application flows before switching traffic.`);
}
if (mode === 'backup') backup().catch(e => { console.error(e.message); process.exitCode=1; });
else if (mode === 'verify') { try { const folder=path.resolve(root,process.argv[3]||''); if (!process.argv[3]) throw new Error('Pass backup folder'); const m=verifyBackup(folder); console.log(`Verified ${Object.keys(JSON.parse(readFileSync(path.join(folder,'SHA256SUMS.json'),'utf8'))).length} files and ${m.objects.length} storage objects.`); } catch(e) { console.error(e.message); process.exitCode=1; } }
else if (mode === 'restore') restore().catch(e => { console.error(e.message); process.exitCode=1; });
else { console.error('Usage: node scripts/production-backup.mjs backup|verify|restore [backup-folder]'); process.exitCode=2; }
