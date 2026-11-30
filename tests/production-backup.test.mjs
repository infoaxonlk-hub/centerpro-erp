import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import {
  assertProjectUrl,
  assertInside,
  resolveBackupFolder,
  safeObjectSegments,
  objectFilePath,
  assertRestoreTarget,
  validateDatabaseUrl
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
  assert.throws(() => safeObjectSegments('../secrets.txt'), /Unsafe Storage object key/);
  assert.throws(() => safeObjectSegments('folder/../../secrets.txt'), /Unsafe Storage object key/);
  assert.throws(() => safeObjectSegments(''), /Invalid Storage object key/);\n  assert.throws(() => safeObjectSegments('folder\\\\..\\\\outside.txt'), /Unsafe Storage object key/);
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
  assert.doesNotThrow(() => validateDatabaseUrl('postgresql://postgres.' + recoveryRef + ':secret@aws-0-ap-south-1.pooler.supabase.com:6543/postgres', recoveryRef));
  assert.throws(() => validateDatabaseUrl('postgresql://postgres:secret@db.' + sourceRef + '.supabase.co:5432/postgres', recoveryRef), /must identify the selected recovery project/);
  assert.throws(() => validateDatabaseUrl('https://example.com', recoveryRef), /must identify project/);\n  assert.throws(() => validateDatabaseUrl('postgresql://postgres:secret@db.' + sourceRef + '.supabase.co:5432/postgres', recoveryRef, 'CENTERPRO_RELEASE_DATABASE_URL'), /CENTERPRO_RELEASE_DATABASE_URL must identify project/);
});
