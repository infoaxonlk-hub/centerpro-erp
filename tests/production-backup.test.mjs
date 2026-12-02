import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import os from 'node:os';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import crypto from 'node:crypto';
import {
  assertProjectUrl,
  assertInside,
  resolveBackupFolder,
  safeObjectSegments,
  objectFilePath,
  assertRestoreTarget,
  validateDatabaseUrl,
  createDumpArgs,
  assertStorageManifestComplete,
  assertEmptyTargetOutput
} from '../scripts/production-backup.mjs';

const sourceRef = 'acypuejhaisnfnmsofda';
const recoveryRef = 'zyxwvutsrqponmlkjihg';

test('project URL must be HTTPS and match the exact Supabase project ref', () => {
  assert.equal(assertProjectUrl('https://' + sourceRef + '.supabase.co', sourceRef, 'SUPABASE_URL'), 'https://' + sourceRef + '.supabase.co');
  assert.throws(() => assertProjectUrl('https://wrong.supabase.co', sourceRef, 'SUPABASE_URL'), /must be the HTTPS Supabase URL/);
  assert.throws(() => assertProjectUrl('http://' + sourceRef + '.supabase.co', sourceRef, 'SUPABASE_URL'), /must be the HTTPS Supabase URL/);
});

test('backup path resolver rejects paths outside backups/production', () => {
  const resolved = resolveBackupFolder(path.join('backups', 'production', 'snapshot-1'));
  assert.ok(resolved.endsWith(path.join('backups', 'production', 'snapshot-1')));
  assert.throws(() => resolveBackupFolder(path.join('..', 'outside')), /outside the allowed backup directory/);
  assert.throws(() => assertInside('/tmp/allowed', '/tmp/allowed'), /outside the allowed backup directory/);
});

test('Storage object keys cannot escape their bucket backup directory', () => {
  assert.deepEqual(safeObjectSegments('documents/2026/report.pdf'), ['documents', '2026', 'report.pdf']);
  assert.deepEqual(safeObjectSegments('docs/report:final.pdf'), ['docs', 'report:final.pdf']);
  const storageRoot = path.resolve(os.tmpdir(), 'backup', 'storage');
  const encodedPath = objectFilePath(storageRoot, 'bucket.name', 'docs/report:final.pdf');
  const relativePath = path.relative(storageRoot, encodedPath);
  // Windows absolute paths contain a drive colon; only encoded object segments must be colon-free.
  assert.deepEqual(relativePath.split(path.sep), ['bucket.name', 'docs', 'report:final.pdf'].map(segment => Buffer.from(segment).toString('hex')));
  assert.ok(!relativePath.includes(':'));
  assert.throws(() => safeObjectSegments('../secrets.txt'), /Unsafe Storage object key/);
  assert.throws(() => safeObjectSegments('folder/../../secrets.txt'), /Unsafe Storage object key/);
  assert.throws(() => safeObjectSegments(''), /Invalid Storage object key/);
  assert.throws(() => safeObjectSegments('folder\\\\..\\\\outside.txt'), /Unsafe Storage object key/);
  assert.throws(() => objectFilePath('/tmp/backup/storage', 'files', '../private.txt'), /Unsafe Storage object key/);
});

test('restore must target a different project and require exact confirmation', () => {
  const manifest = { project_ref: sourceRef };
  assert.doesNotThrow(() => assertRestoreTarget(manifest, recoveryRef, recoveryRef));
  assert.throws(() => assertRestoreTarget(manifest, sourceRef, sourceRef), /separate recovery project/);
  assert.throws(() => assertRestoreTarget(manifest, recoveryRef, 'another-ref'), /exactly match/);
});

test('restore database URL must identify selected recovery project', () => {
  assert.doesNotThrow(() => validateDatabaseUrl('postgresql://postgres:secret@db.' + recoveryRef + '.supabase.co:5432/postgres', recoveryRef));
  assert.doesNotThrow(() => validateDatabaseUrl('postgresql://postgres:secret@db.' + recoveryRef + '.supabase.com:5432/postgres', recoveryRef));
  assert.doesNotThrow(() => validateDatabaseUrl('postgresql://postgres.' + recoveryRef + ':secret@aws-0-ap-south-1.pooler.supabase.com:6543/postgres', recoveryRef));
  assert.throws(() => validateDatabaseUrl('postgresql://postgres:secret@db.' + sourceRef + '.supabase.co:5432/postgres', recoveryRef), /must identify project/);
  assert.throws(() => validateDatabaseUrl('https://example.com', recoveryRef), /must identify project/);
  assert.throws(() => validateDatabaseUrl('postgresql://postgres.' + recoveryRef + ':secret@db.other-project.supabase.co:5432/postgres', recoveryRef), /must identify project/);
  assert.throws(() => validateDatabaseUrl('postgresql://postgres:secret@db.' + sourceRef + '.supabase.co:5432/postgres', recoveryRef, 'CENTERPRO_RELEASE_DATABASE_URL'), /CENTERPRO_RELEASE_DATABASE_URL must identify project/);
});


test('Supabase CLI dump arguments use --db-url and preserve dump modes', () => {
  const databaseUrl = 'postgresql://postgres:secret@db.' + sourceRef + '.supabase.com:5432/postgres';
  assert.deepEqual(createDumpArgs(databaseUrl, 'roles.sql', ['--role-only']), [
    'db', 'dump', '--db-url', databaseUrl, '--role-only', '-f', 'roles.sql'
  ]);
  assert.deepEqual(createDumpArgs(databaseUrl, 'schema.sql'), [
    'db', 'dump', '--db-url', databaseUrl, '-f', 'schema.sql'
  ]);
  assert.deepEqual(createDumpArgs(databaseUrl, 'data.sql', ['--data-only', '--use-copy']), [
    'db', 'dump', '--db-url', databaseUrl, '--data-only', '--use-copy', '-f', 'data.sql'
  ]);
});


test('Storage manifest must match every backed-up object file exactly', () => {
  const temp = mkdtempSync(path.join(os.tmpdir(), 'centerpro-backup-manifest-'));
  const storageRoot = path.join(temp, 'storage');
  try {
    const objectBytes = Buffer.from('file-content');
    const file = objectFilePath(storageRoot, 'private-bucket', 'docs/statement.pdf');
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, objectBytes);
    const relativeFile = path.relative(storageRoot, file).split(path.sep).join('/');
    const manifest = {
      buckets: [{ name: 'private-bucket' }],
      objects: [{
        bucket: 'private-bucket',
        key: 'docs/statement.pdf',
        file: relativeFile,
        bytes: objectBytes.length,
        sha256: crypto.createHash('sha256').update(objectBytes).digest('hex')
      }]
    };

    assert.doesNotThrow(() => assertStorageManifestComplete(storageRoot, manifest));
    assert.throws(
      () => assertStorageManifestComplete(storageRoot, { ...manifest, objects: [] }),
      /Storage file is missing from manifest/
    );
    assert.throws(
      () => assertStorageManifestComplete(storageRoot, { buckets: [], objects: manifest.objects }),
      /unknown bucket/
    );
    assert.throws(
      () => assertStorageManifestComplete(storageRoot, { ...manifest, objects: [...manifest.objects, ...manifest.objects] }),
      /Duplicate Storage object/
    );
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
});

test('restore preflight only allows a confirmed empty public schema', () => {
  assert.doesNotThrow(() => assertEmptyTargetOutput('empty\n'));
  assert.throws(() => assertEmptyTargetOutput('occupied\n'), /public schema is not empty/);
  assert.throws(() => assertEmptyTargetOutput(''), /public schema is not empty/);
});
