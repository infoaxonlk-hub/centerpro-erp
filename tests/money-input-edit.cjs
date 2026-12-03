const assert=require("node:assert/strict"),fs=require("node:fs"),ts=require("typescript"),vm=require("node:vm");
const m={exports:{}};vm.runInNewContext(ts.transpileModule(fs.readFileSync("lib/money.ts","utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText,{module:m,exports:m.exports,Intl});
const {normalizeMoneyEdit,groupMoneyEdit,moneyEditCaret}=m.exports;
for(const [input,raw,display] of [["100000","100000","100,000"],["100,000.5","100000.5","100,000.5"],["Rs. 1,234.50","1234.50","1,234.50"],["1000.","1000.","1,000."],["","",""],[".5",".5",".5"]]){assert.equal(normalizeMoneyEdit(input),raw);assert.equal(groupMoneyEdit(raw),display);}
for(const input of ["1e5","12.345","abc","-1","1.2.3"])assert.equal(normalizeMoneyEdit(input),null);
assert.equal(moneyEditCaret("100,000",4),5);assert.equal(moneyEditCaret("1,000",1),1);
console.log("PASS: live grouping, decimal editing and caret mapping");
