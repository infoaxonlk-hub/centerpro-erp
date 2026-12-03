const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const root = path.resolve(__dirname, '..');
const files = [
  'app/dashboard/purchases/new/purchase-form.tsx',
  'app/dashboard/purchases/new/detailed-purchase-entry.tsx',
  'app/dashboard/purchases/new/page.tsx',
  'lib/offline-pos.ts',
  'lib/purchase-quantity-summary.ts',
];
for (const file of files) {
  const absolute = path.join(root, file);
  const source = fs.readFileSync(absolute, 'utf8');
  const syntax = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true,
    file.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  assert.equal(syntax.parseDiagnostics.length, 0, `Syntax errors in ${file}`);
}
const form = fs.readFileSync(path.join(root, files[0]), 'utf8');
const detailed = fs.readFileSync(path.join(root, files[1]), 'utf8');
const store = fs.readFileSync(path.join(root, 'lib/offline-pos.ts'), 'utf8');
assert(form.includes('Hold & new purchase'));
assert(form.includes('listPosDrafts<PurchaseDraft>'));
assert(form.includes('await savePosDraft(draftKey, snapshot)'));
assert(form.includes('quantityWithUnits'));
assert(!form.includes('<small>Paid (excl. credit)</small>'));
assert(!form.includes('<small>Credit balance</small>'));
assert(form.includes('Math.abs(allocationDifference) > 0.001'), 'Payment validation must remain');
assert(!detailed.includes('Purchase labor session'), 'Weighing screen should not offer labor session selection');
assert(!detailed.includes('onLaborSessionChange'), 'Detailed view should not change labor session state');
assert(form.includes('className="labor-pos-fields"'), 'Labor session must remain in Payment Window');
assert(store.includes('row.key === baseKey || row.key.startsWith(`${baseKey}:`)'));
const code = fs.readFileSync(path.join(root, 'lib/purchase-quantity-summary.ts'), 'utf8');
const js = ts.transpileModule(code, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText;
const moduleShim = {exports: {}};
new Function('module', 'exports', js)(moduleShim, moduleShim.exports);
const {formatPurchaseQuantityByUnit} = moduleShim.exports;
assert.equal(formatPurchaseQuantityByUnit([
  {product_id:'a', quantity:10.5}, {product_id:'b',quantity:2}, {product_id:'a', quantity:3}
], [{id:'a',unit_of_measure:'KG'},{id:'b',unit_of_measure:'PCS'}]), '13.5 KG · 2 PCS');
assert.equal(formatPurchaseQuantityByUnit([], []), '0');
console.log('PASS: CenterPro 044 purchase UI, multi-draft, labor and UOM checks');

// Exercise the actual POS quantity field without a browser or database.
assert(form.includes('<PurchaseQuantityInput'), 'POS quantity must use the editable quantity field');
const quantitySource = fs.readFileSync(path.join(root,'components/purchase-quantity-input.tsx'),'utf8');
const quantityJs = ts.transpileModule(quantitySource,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020,jsx:ts.JsxEmit.ReactJSX}}).outputText;
let draft = null;
const quantityModule={exports:{}};
new Function('require','module','exports',quantityJs)(id=>{
  if(id==='react')return {useState:()=>[draft,next=>{draft=next;}]};
  if(id==='react/jsx-runtime')return {jsx:(type,props)=>({type,props})};
  throw Error('Unexpected import '+id);
},quantityModule,quantityModule.exports);
const {PurchaseQuantityInput,normalizePurchaseQuantityEdit}=quantityModule.exports;
let quantity=0;
const field=()=>PurchaseQuantityInput({value:quantity,onValueChange:next=>{quantity=next;}}).props;
const type=text=>field().onChange({currentTarget:{value:text}});
assert.equal(field().value,'');
assert.equal(field().placeholder,'0');
assert.equal(field().inputMode,'decimal');
type('0');type('05');assert.equal(quantity,5);assert.equal(field().value,'5');
type('');assert.equal(quantity,0);assert.equal(field().value,'');
type('0.');assert.equal(field().value,'0.');type('0.125');assert.equal(quantity,0.125);assert.equal(field().value,'0.125');
type('0.1259');assert.equal(quantity,0.125);type('-2');assert.equal(quantity,0.125);
quantity=3;assert.equal(field().value,'3');let selected=false;field().onFocus({currentTarget:{select:()=>{selected=true;}}});assert(selected);
field().onKeyDown({key:'ArrowUp',preventDefault(){}});assert.equal(quantity,3.001);
type('');field().onBlur();assert.equal(quantity,0);assert.equal(field().value,'');
assert.equal(normalizePurchaseQuantityEdit('000.250'),'0.250');
console.log('PASS: POS purchase quantity can be cleared, typed without leading zeroes and edited with three decimal places');
