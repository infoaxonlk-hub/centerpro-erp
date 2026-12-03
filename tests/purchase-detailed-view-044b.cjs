const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const root = path.resolve(__dirname, '..');
const file = 'app/dashboard/purchases/new/purchase-form.tsx';
const source = fs.readFileSync(path.join(root, file), 'utf8');
const parsed = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
assert.equal(parsed.parseDiagnostics.length, 0, 'Purchase form syntax must be valid');
for (const expected of [
  'aria-label="Purchase view"',
  '<option value="detailed">Paddy Purchasing</option>',
  'changeEntryMode(e.target.value as "pos" | "detailed")',
  'Select Paddy Purchasing from Purchase view',
  'if ((draft.lines.length || draft.checkout) && (draft.entryMode',
  'localStorage.getItem(`centerpro-purchase-view:${baseDraftKey}`)',
  'localStorage.setItem(`centerpro-purchase-view:${baseDraftKey}`, mode)',
  'entryMode==="pos"&&sacksRequired',
  '<DetailedPurchaseEntry',
  'Hold & new purchase',
  'quantityWithUnits',
]) assert(source.includes(expected), `Missing view restoration behavior: ${expected}`);
assert(!source.includes('sacksRequired?"detailed"'), 'Sack-tracked products must not force a mode change');
assert.equal((source.match(/localStorage\.setItem\(`centerpro-purchase-view:/g)||[]).length,1,'Only explicit view changes should update the saved preference');
console.log('PASS: Manual Paddy Purchasing selector and draft safety');
