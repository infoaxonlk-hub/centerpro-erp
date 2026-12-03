const assert=require('node:assert/strict'),fs=require('node:fs'),ts=require('typescript'),vm=require('node:vm');
function load(file){const m={exports:{}};vm.runInNewContext(ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText,{module:m,exports:m.exports});return m.exports;}
const {productionAllocationPreview,productionMaterialPreview}=load('lib/production-cost-preview.ts');
const lots=[{center_id:'c',location_id:'a',product_id:'p',quality_id:'q',lot_id:null,available_quantity:10,inventory_value:100},{center_id:'c',location_id:'b',product_id:'p',quality_id:'q',lot_id:null,available_quantity:8,inventory_value:160},{center_id:'other',location_id:'b',product_id:'p',quality_id:'q',lot_id:null,available_quantity:100,inventory_value:100}];
const row=(location,quantity)=>({product_id:'p',quality_id:'q',source_location_id:location,quantity});
const inputs=[row('a',6),row('b',5),row('a',3)];
const result=productionAllocationPreview(inputs,lots,'c','a');
assert.deepEqual(Array.from(result,r=>r.available),[10,8,4]);
assert.equal(productionMaterialPreview(inputs,lots,'c','a'),190);
assert.equal(productionMaterialPreview([row('b',9)],lots,'c','a'),null);
assert.equal(productionMaterialPreview([row(null,2)],lots,'c','a'),20);
const {scaleManufacturingBom}=load('lib/manufacturing-bom.ts');
const bom={finished_product_id:'p',finished_quality_id:'q',production_center_id:'c',source_location_id:'a',destination_center_id:'c',destination_location_id:'b',finished_quantity:1,manufacturing_bom_components:[{id:'one',product_id:'p',quality_id:'q',quantity:2,source_location_id:'b'},{id:'old',product_id:'p',quality_id:'q',quantity:1}],manufacturing_bom_byproducts:[],manufacturing_bom_operations:[]};
assert.deepEqual(Array.from(scaleManufacturingBom(bom,2).inputs,x=>x.source_location_id),['b','a']);
console.log('PASS per-component location allocation and legacy BoM fallback');
