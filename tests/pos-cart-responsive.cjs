const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const root = path.resolve(__dirname, '..');
const read = name => fs.readFileSync(path.join(root,name),'utf8');
const purchase = read('app/dashboard/purchases/new/purchase-form.tsx');
const sales = read('app/dashboard/sales/sales-pos.tsx');
const css = read('app/dashboard/sales/sales-pos.css');
const shared = read('app/purchase-pos.css');
for(const [name, source] of [['purchase-form.tsx',purchase],['sales-pos.tsx',sales]]){
  assert.equal(ts.createSourceFile(name,source,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX).parseDiagnostics.length,0);
}
assert(purchase.includes('className="purchase-order-icon purchase-cart-shortcut"'));
assert(purchase.includes('aria-controls="purchase-pos-cart"'));
assert(purchase.includes('id="purchase-pos-cart"'));
assert(purchase.includes('cartRef.current?.focus({ preventScroll: true })'));
assert(purchase.includes('<span className="purchase-order-count">{lines.length}</span>'));
assert(!purchase.includes('className="pos-mobile-cart-jump"'));
assert(sales.includes('aria-controls="sales-pos-cart"'));
assert(css.includes('grid-template-columns:repeat(auto-fit,minmax(min(100%,176px),1fr))'));
assert(css.includes('grid-template-columns:44px minmax(0,1fr) 44px'));
assert(css.includes('.sales-pos-full .pos-cart-line .sales-unit-price>input'));
assert(css.includes('width:100%;min-width:0;max-width:100%;height:44px;box-sizing:border-box'));
assert(shared.includes('@media(max-width:340px)'));
console.log('PASS: Purchase cart access and responsive Sales quantity/price layout guards');
