const assert=require("node:assert/strict");
const fs=require("node:fs");
const ts=require("typescript");
const vm=require("node:vm");
const moduleObject={exports:{}};
vm.runInNewContext(ts.transpileModule(fs.readFileSync("lib/money.ts","utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText,{module:moduleObject,exports:moduleObject.exports,Intl});
const {formatMoney}=moduleObject.exports;
for(const [input,expected] of [[0,"Rs. 0.00"],[1000,"Rs. 1,000.00"],[100000,"Rs. 100,000.00"],["1234567.5","Rs. 1,234,567.50"],[-1200.25,"-Rs. 1,200.25"],[1.5,"Rs. 1.50"],[NaN,"—"]]) assert.equal(formatMoney(input),expected);
console.log("PASS: consistent rupee display");
