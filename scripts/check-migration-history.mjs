import { execFileSync } from 'node:child_process';
import { catalog, identity, assert, root } from './release-migrations.mjs';

assert(/^[a-f0-9]{40}$/.test(process.env.BASE_SHA || ''), 'Exact base commit required');
let old;
try {
  old = JSON.parse(execFileSync('git', ['show', `${process.env.BASE_SHA}:deployment/migrations/manifest.json`], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })).files;
} catch {
  // First adoption: compare all SQL tracked on the PR base, not an invented empty baseline.
  const { hash, canonical } = await import('./release-migrations.mjs');
  const names = execFileSync('git', ['ls-tree', '-r', '--name-only', process.env.BASE_SHA, 'supabase/migrations'], { cwd: root, encoding: 'utf8' }).trim().split('\n').filter(n => n.endsWith('.sql')).sort();
  old = names.map(name => ({ file_name: name.split('/').at(-1), sha256: hash(canonical(execFileSync('git', ['show', `${process.env.BASE_SHA}:${name}`], { cwd: root, encoding: 'utf8' }))), kind: name.includes('verify') ? 'verification' : 'migration' }));
}
// One-time repair of the exact pre-fix development manifest: 069 was added
// lexically before 073, which was already released on main. Preserve all
// identities and correct only those two positions. All other bases are strict.
const baseManifestBlob = '75f8c98a9bd20b2c8350bb40ba39970f8cf14bde';
let actualBaseBlob;
try {
  actualBaseBlob = execFileSync('git', ['rev-parse', `${process.env.BASE_SHA}:deployment/migrations/manifest.json`], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
} catch {}
if (actualBaseBlob === baseManifestBlob) {
  assert(old.length === 68 && old.at(-2).file_name === '069_cancellation_return_guard_order.sql' && old.at(-1).file_name === '073_manufacturing_bom_categories.sql', 'Unexpected legacy manifest');
  old = [...old.slice(0, -2), old.at(-1), old.at(-2)];
}
const current = catalog().map(identity);
assert(current.length >= old.length, 'Historical migration removed');
for (let i = 0; i < old.length; i++) {
  assert(JSON.stringify(current[i]) === JSON.stringify(identity(old[i])), `Historical migration changed, removed or reordered: ${old[i].file_name}`);
}
console.log(`Historical migration identities and execution order preserved (${old.length}); new migrations must be appended.`);
