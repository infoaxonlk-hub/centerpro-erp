process.on("uncaughtException",e=>{console.error(e.stack,e.where??"",e.query??"");process.exit(1)});
// Isolated PostgreSQL regression: business entitlements and admin permissions stay
// separate until a platform operator explicitly grants the selected admin access.
import { readFile, readdir } from "node:fs/promises";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { pathToFileURL } from "node:url";

if (!process.env.PGLITE_MODULE) throw new Error("Set PGLITE_MODULE to @electric-sql/pglite/dist/index.js");
const { PGlite } = await import(pathToFileURL(process.env.PGLITE_MODULE).href);
const db = new PGlite();
await db.exec(`
create schema auth; create schema storage;
create role authenticated; create role anon; create role service_role bypassrls;
create table auth.users(id uuid primary key,email text);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.user',true),'')::uuid $$;
create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
create table storage.objects(id uuid primary key default gen_random_uuid(),bucket_id text,name text);
alter table storage.objects enable row level security;
create function storage.foldername(text) returns text[] language sql as $$ select string_to_array($1,'/') $$;
grant usage on schema public,auth,storage to authenticated,anon,service_role;
grant select on storage.objects to authenticated;
alter default privileges in schema public grant select,insert,update,delete on tables to authenticated;
alter default privileges in schema public grant usage,select on sequences to authenticated;
alter default privileges in schema public grant all on tables to service_role;
alter default privileges in schema public grant usage,select on sequences to service_role;
`);
for (const name of (await readdir(new URL("../supabase/migrations/",import.meta.url)))
  .filter(name=>name.endsWith(".sql")&&!name.includes("verify")).sort()) {
  const sql=(await readFile(new URL("../supabase/migrations/"+name,import.meta.url),"utf8"))
    .replace("create extension if not exists pgcrypto;","");
  try { await db.exec(sql); } catch(error) { throw new Error("Migration "+name+": "+error.message); }
}


const org=randomUUID(),otherOrg=randomUUID(),admin=randomUUID(),outsider=randomUUID(),center=randomUUID(),loc=randomUUID(),loc2=randomUUID(),supplier=randomUUID();
await db.query("insert into organizations(id,name) values($1,'Sacks'),($2,'Other')",[org,otherOrg]);
await db.query("insert into business_subscriptions(organization_id) values($1),($2) on conflict do nothing",[org,otherOrg]);
await db.query("insert into business_module_entitlements(organization_id,module_key,enabled) select o.id,m.key,true from organizations o cross join business_module_catalog m on conflict(organization_id,module_key) do update set enabled=true");
for(const[id,oid]of[[admin,org],[outsider,otherOrg]]){await db.query("insert into auth.users(id) values($1)",[id]);await db.query("insert into profiles(id,organization_id,full_name,role,permissions) values($1,$2,'Tester','admin',array['dashboard','purchases','sales','stock','stock_adjustment','masters','cash','labor','payment_reports'])",[id,oid]);}
await db.query("insert into centers(id,organization_id,code,name,allow_multiple_locations) values($1,$2,'C','Center',true)",[center,org]);
await db.query("insert into locations(id,center_id,code,name,is_default) values($1,$2,'MAIN','Main',true),($3,$2,'SECOND','Second',false)",[loc,center,loc2]);
await db.query("insert into suppliers(id,organization_id,name) values($1,$2,'Supplier')",[supplier,org]);
await db.query("select set_config('test.user',$1,false)",[admin]);
await db.exec("set role authenticated");


async function product(code){const id=(await db.query("select create_product_with_pricing($1,$1,null,'KG',999,false,true) id",[code])).rows[0].id;return{id,quality:(await db.query('select id from product_qualities where product_id=$1',[id])).rows[0].id};}
const raw=await product('RAW'),rice=await product('RICE'),bran=await product('BRAN'),bags=await product('BAG'),packed=await product('PACK'),fractional=await product('FRACTION');
async function buy(p,qty,price,number){return(await db.query("select * from confirm_queued_purchase_with_lots($1,$2,$3,'Cost test',$4::jsonb,$5::jsonb)",[randomUUID(),center,supplier,JSON.stringify([{product_id:p.id,quality_id:p.quality,location_id:loc,quantity:qty,actual_price:price,lot_selection:{mode:'number',number}}]),JSON.stringify([{method:'credit',amount:qty*price}])])).rows[0];}
await buy(raw,10,10,'CHEAP');await buy(raw,10,30,'EXPENSIVE');await buy(bags,10,2,'BAGS');
const lot=async number=>(await db.query('select id from purchase_lots where lot_number=$1',[number])).rows[0].id;
const input=(p,quantity,lot_id)=>({input_kind:'raw_material',product_id:p.id,quality_id:p.quality,quantity,lot_id});
const output=(p,quantity,cost_share_percent=0)=>({output_kind:'main',product_id:p.id,quality_id:p.quality,quantity,cost_share_percent});
const base={center_id:center,location_id:loc,process_type:'milling',method:'own',operation_cost_basis:'per_hour',operation_cost_rate:5,operation_hours:2,inputs:[input(raw,4,await lot('EXPENSIVE'))],outputs:[output(rice,3,75),{...output(bran,1,25),output_kind:'byproduct'}]};
const save=async data=>(await db.query('select * from save_manufacturing_order(null,$1::jsonb)',[JSON.stringify(data)])).rows[0].order_id;
const complete=async id=>(await db.query('select * from complete_manufacturing_order($1)',[id])).rows[0];
const n=async(table)=>(await db.query('select count(*)::int n from '+table)).rows[0].n;
const value=async() =>Number((await db.query("select sum(case when movement_type in ('purchase_in','transfer_in','adjustment_in') then inventory_value else -inventory_value end) v from stock_movements")).rows[0].v);
const report=async()=>(await db.query("select profit_loss_report('2020-01-01','2099-12-31') r")).rows[0].r;
const openingValue=await value(),openingMoves=await n('stock_movements');
const order=await save(base);assert.equal(await n('manufacturing_cost_entries'),0);assert.equal(await n('stock_movements'),openingMoves);assert.equal((await report()).cogs,0);
const finished=await complete(order);assert.equal(Number(finished.total_cost),130); // 4*30, NOT product default 999 or pooled average 20.
assert.equal(await value(),openingValue+10);assert.equal((await report()).cogs,0);
const produced=(await db.query('select * from manufacturing_order_outputs where order_id=$1 order by quantity desc',[order])).rows;
assert.equal(Number(produced[0].line_cost),97.5);assert.equal(Number(produced[0].unit_cost),32.5);assert.equal(Number(produced[1].line_cost),32.5);
assert.equal(produced.reduce((s,x)=>s+Number(x.line_cost),0),130);assert.ok(produced.every(x=>x.stock_lot_id&&x.stock_movement_id));
const costCount=await n('manufacturing_cost_entries');await complete(order);assert.equal(await n('manufacturing_cost_entries'),costCount);assert.equal(Number((await complete(order)).total_cost),130);
async function sell(p,quantity,price=100){return(await db.query("select confirm_center_sale($1,$2,null,'Cost sale',$3::jsonb,$4::jsonb) id",[randomUUID(),center,JSON.stringify([{product_id:p.id,quality_id:p.quality,location_id:loc,quantity,unit_price:price}]),JSON.stringify([{method:'cash',amount:quantity*price}])])).rows[0].id;}
const sale=await sell(rice,1);let pnl=await report();assert.equal(pnl.revenue,100);assert.equal(pnl.cogs,32.5);assert.equal(pnl.grossProfit,67.5);assert.equal(pnl.operatingExpenses,0);assert.equal(pnl.netProfit,67.5);
const riceLeft=(await db.query('select * from stock_lot_valuations() where product_id=$1',[rice.id])).rows[0];assert.equal(Number(riceLeft.available_quantity),2);assert.equal(Number(riceLeft.inventory_value),65);
assert.equal(Number((await db.query('select cogs_value from sales_order_lines where sales_order_id=$1',[sale])).rows[0].cogs_value),32.5);
const saleLine=(await db.query('select id from sales_order_lines where sales_order_id=$1',[sale])).rows[0].id;
const ret=(await db.query("select request_bill_return('sale',$1,'Cost reversal',$2::jsonb) id",[sale,JSON.stringify([{line_id:saleLine,quantity:1}])])).rows[0].id;
await db.query("select review_bill_return($1,true,'Approved')",[ret]);pnl=await report();assert.equal(pnl.revenue,0);assert.equal(pnl.cogs,0);
 
// A partial approved sales return must remain protected from full bill cancellation.
// The return creates an unapplied credit note for a cash sale; cancelling the
// original cash receipt as well would double-reverse the customer's value.
const beforeGuardedSale=await report();
const guardedProduct=await product('RETURN_CANCEL_GUARD');
await buy(guardedProduct,10,10,'RETURN-CANCEL-GUARD');
const guardedSale=await sell(guardedProduct,10,20);
const guardedSaleLine=(await db.query('select id from sales_order_lines where sales_order_id=$1',[guardedSale])).rows[0].id;
const guardedReturn=(await db.query("select request_bill_return('sale',$1,'Partial return before cancellation',$2::jsonb) id",[guardedSale,JSON.stringify([{line_id:guardedSaleLine,quantity:3}])])).rows[0].id;
await db.query("select review_bill_return($1,true,'Approved')",[guardedReturn]);
const beforeGuardedCancel=await report();
assert.equal(beforeGuardedCancel.revenue,beforeGuardedSale.revenue+140);
assert.equal(beforeGuardedCancel.cogs,beforeGuardedSale.cogs+70);
const guardedCancel=(await db.query("select request_bill_cancellation('sale',$1,'Cancellation after partial return') id",[guardedSale])).rows[0].id;
await assert.rejects(
  ()=>db.query("select review_bill_cancellation($1,true,'Approved')",[guardedCancel]),
  /Resolve pending or approved return requests before cancelling this bill/
);
assert.equal((await db.query('select status from sales_orders where id=$1',[guardedSale])).rows[0].status,'confirmed');
assert.equal((await db.query('select status from bill_cancel_requests where id=$1',[guardedCancel])).rows[0].status,'pending');
assert.equal((await db.query("select count(*)::int n from stock_movements where reference_type='sale_cancellation' and reference_id=$1",[guardedCancel])).rows[0].n,0);
const afterGuardedCancel=await report();
assert.equal(afterGuardedCancel.revenue,beforeGuardedCancel.revenue);
assert.equal(afterGuardedCancel.cogs,beforeGuardedCancel.cogs);

// One recorded labor expense replaces, rather than adds to, the configured rate.
const category=(await db.query("insert into expense_categories(organization_id,code,name) values($1,'PROD','Production') returning id",[org])).rows[0].id;
const expense=async amount=>(await db.query("select create_center_expense($1,$2,current_date,'Mill service',$3,'credit') id",[center,category,amount])).rows[0].id;
const laborExpense=await expense(12),externalExpense=await expense(7);
const external=await save({...base,method:'external',supplier_id:supplier,operation_expense_id:laborExpense,external_expense_id:externalExpense,operation_hours:99,external_mill_fee_per_kg:999,inputs:[input(raw,2,await lot('EXPENSIVE'))],outputs:[output(rice,1)]});
assert.equal(Number((await complete(external)).total_cost),79);assert.equal((await report()).operatingExpenses,0);assert.equal(await n('expenses'),2);
const entries=(await db.query('select * from manufacturing_cost_entries where order_id=$1',[external])).rows;assert.equal(entries.filter(x=>x.expense_id).length,2);assert.equal(entries.reduce((s,x)=>s+Number(x.amount),0),79);
await db.exec('reset role');await assert.rejects(()=>db.query('update expenses set amount=20 where id=$1',[laborExpense]),/immutable/);await db.exec('set role authenticated');
const duplicated=await save({...base,operation_expense_id:laborExpense,inputs:[input(raw,1,await lot('EXPENSIVE'))],outputs:[output(rice,1)]});
const beforeFail=await value(),beforeCount=await n('stock_movements');await assert.rejects(()=>complete(duplicated),/already been capitalized/);assert.equal(await value(),beforeFail);assert.equal(await n('stock_movements'),beforeCount);
// Packing: exact bulk cost + bag stock + hourly labor, with six-decimal residual.
const riceLot=produced[0].stock_lot_id;
const packing=await save({center_id:center,location_id:loc,process_type:'packing',method:'own',rice_variety:'Standard',operation_cost_basis:'per_hour',operation_cost_rate:3,operation_hours:2,inputs:[{...input(rice,2,riceLot),input_kind:'bulk_rice'}],outputs:[{...output(packed,2),output_kind:'packed',package_size_kg:1,packaging_product_id:bags.id,packaging_quality_id:bags.quality}]});
assert.equal(Number((await complete(packing)).total_cost),75); // 65 rice + 4 bags + 6 labor.
const packedLine=(await db.query('select * from manufacturing_order_outputs where order_id=$1',[packing])).rows[0];assert.equal(Number(packedLine.unit_cost),37.5);
const beforePackedSale=await report();
await sell(packed,1,80);pnl=await report();assert.equal(pnl.cogs-beforePackedSale.cogs,37.5);assert.equal(pnl.revenue-beforePackedSale.revenue,80);assert.equal(pnl.grossProfit-beforePackedSale.grossProfit,42.5);
const cancelSold=await sell(packed,1,80),cancelRequest=(await db.query("select request_bill_cancellation('sale',$1,'Exact cost cancellation') id",[cancelSold])).rows[0].id;
await db.query("select review_bill_cancellation($1,true,'Approved')",[cancelRequest]);const afterPackedCancellation=await report();assert.equal(afterPackedCancellation.cogs,pnl.cogs);assert.equal(afterPackedCancellation.revenue,pnl.revenue);
const beforeTransfer=await value(),beforeTransferCogs=(await report()).cogs,transferId=randomUUID();
await db.query("select create_stock_transfer($1,$2,$3,$2,$4,$5::jsonb,'Valued transfer')",[transferId,center,loc,loc2,JSON.stringify([{product_id:rice.id,quality_id:rice.quality,quantity:1}])]);
assert.equal(await value(),beforeTransfer);assert.equal((await report()).cogs,beforeTransferCogs);
assert.equal(Number((await db.query('select total_value from stock_transfers where request_id=$1',[transferId])).rows[0].total_value),32.5);
await db.query("select create_stock_scrap($1,$2,$3,$4::jsonb,'Valued scrap')",[randomUUID(),center,loc2,JSON.stringify([{product_id:rice.id,quality_id:rice.quality,quantity:1}])]);
assert.equal((await report()).scrapLoss,32.5);assert.equal(await value(),beforeTransfer-32.5);
// Reused lot gets its remaining value, not the old/original or last receipt cost.
await buy(raw,2,50,'EXPENSIVE');
const remainingLot=(await db.query('select * from stock_lot_valuations() where lot_id=$1',[await lot('EXPENSIVE')])).rows[0];assert.equal(Number(remainingLot.inventory_value),220);assert.equal(Number(remainingLot.available_quantity),6);
const fraction=await save({...base,operation_hours:0,inputs:[input(raw,3,await lot('EXPENSIVE'))],outputs:[output(fractional,3)]});assert.equal(Number((await complete(fraction)).total_cost),110);
const fractionOut=(await db.query('select * from manufacturing_order_outputs where order_id=$1',[fraction])).rows[0];assert.equal(Number(fractionOut.line_cost),110);assert.equal(Number(fractionOut.unit_cost),36.666667);
const fval=(await db.query('select inventory_value from stock_movements where id=$1',[fractionOut.stock_movement_id])).rows[0];assert.equal(Number(fval.inventory_value),110);
const beforeFractionSales=(await report()).cogs;await sell(fractional,1,80);await sell(fractional,2,80);assert.equal((await report()).cogs-beforeFractionSales,110);
assert.equal((await db.query('select * from stock_lot_valuations() where product_id=$1',[fractional.id])).rows.length,0);
const invalidShares=await save({...base,inputs:[input(raw,1,await lot('CHEAP'))],outputs:[output(rice,1,60),output(bran,1,30)]});
const beforeShares=[await n('stock_movements'),await n('manufacturing_cost_entries'),await value()];await assert.rejects(()=>complete(invalidShares),/shares must total/);assert.deepEqual([await n('stock_movements'),await n('manufacturing_cost_entries'),await value()],beforeShares);
await assert.rejects(()=>save({...base,operation_expense_id:randomUUID()}),/Invalid production expense/);
// A blended-lot purchase return removes current carrying value; the historic
// supplier credit difference is explicit, rather than leaving value at zero qty.
const blend=await product('BLEND');const blendPurchase=await buy(blend,10,10,'BLEND-LOT');await buy(blend,10,30,'BLEND-LOT');await sell(blend,10,100);
const blendLine=(await db.query('select id from purchase_order_lines where purchase_order_id=$1',[blendPurchase.purchase_id])).rows[0].id;
const blendReturn=(await db.query("select request_bill_return('purchase',$1,'Carrying value return',$2::jsonb) id",[blendPurchase.purchase_id,JSON.stringify([{line_id:blendLine,quantity:10}])])).rows[0].id;
await db.query("select review_bill_return($1,true,'Approved')",[blendReturn]);
assert.equal((await db.query('select * from stock_lot_valuations() where product_id=$1',[blend.id])).rows.length,0);assert.equal((await report()).purchaseCostVariance,-100);
assert.ok(Math.abs((await report()).closingInventory-await value())<0.000001);
const reconciled=await report();assert.equal(reconciled.revenue,1460);assert.equal(reconciled.cogs,417.5);assert.equal(reconciled.grossProfit,1042.5);assert.equal(reconciled.operatingExpenses,0);assert.equal(reconciled.netProfit,910);assert.equal(reconciled.closingInventory,405);
// P&L edge cases: center isolation, Sri Lanka month boundaries, and
// production expenses capitalized in a later reporting period.
async function buyAt(p,qty,price,number,centerId,locationId){
 return (await db.query("select * from confirm_queued_purchase_with_lots($1,$2,$3,'P&L edge test',$4::jsonb,$5::jsonb)",[randomUUID(),centerId,supplier,JSON.stringify([{product_id:p.id,quality_id:p.quality,location_id:locationId,quantity:qty,actual_price:price,lot_selection:{mode:'number',number}}]),JSON.stringify([{method:'credit',amount:qty*price}])])).rows[0];
}
async function sellAt(p,quantity,price,centerId,locationId){
 return (await db.query("select confirm_center_sale($1,$2,null,'P&L edge test',$3::jsonb,$4::jsonb) id",[randomUUID(),centerId,JSON.stringify([{product_id:p.id,quality_id:p.quality,location_id:locationId,quantity,unit_price:price}]),JSON.stringify([{method:'cash',amount:quantity*price}])])).rows[0].id;
}
// A second center must be included in the all-centers report and excluded
// from the first center's report without leaking values across the filter.
const center2=randomUUID(),loc3=randomUUID();
// Seed the second center as the database owner: this test targets P&L report
// center filtering, not the separate center-creation RLS policy.
await db.exec('reset role');
await db.query("insert into centers(id,organization_id,code,name,allow_multiple_locations) values($1,$2,'C2','Second Center',true)",[center2,org]);
await db.query("insert into locations(id,center_id,code,name,is_default) values($1,$2,'MAIN','Second Center Main',true)",[loc3,center2]);
await db.exec('set role authenticated');
const centerProduct=await product('CENTER_SCOPE');
await buyAt(centerProduct,2,10,'CENTER-SCOPE',center2,loc3);
await sellAt(centerProduct,1,25,center2,loc3);
const allCenters=await report();
const secondCenter=(await db.query("select profit_loss_report('2020-01-01','2099-12-31',$1) r",[center2])).rows[0].r;
const firstCenter=(await db.query("select profit_loss_report('2020-01-01','2099-12-31',$1) r",[center])).rows[0].r;
assert.equal(secondCenter.revenue,25);assert.equal(secondCenter.cogs,10);assert.equal(secondCenter.netProfit,15);
assert.equal(firstCenter.revenue,allCenters.revenue-25);assert.equal(firstCenter.cogs,allCenters.cogs-10);
assert.equal(allCenters.revenue,firstCenter.revenue+secondCenter.revenue);
assert.equal(allCenters.cogs,firstCenter.cogs+secondCenter.cogs);

// Reports use inclusive Sri Lanka calendar dates, including the exact
// 23:59:59 -> 00:00:00 month transition.
const monthProduct=await product('MONTH_BOUNDARY');
await buyAt(monthProduct,2,10,'MONTH-BOUNDARY',center,loc);
const monthSale=await sellAt(monthProduct,1,50,center,loc);
await db.exec('reset role');
await db.exec('alter table public.sales_orders disable trigger all; alter table public.stock_movements disable trigger all;');
await db.query("update sales_orders set confirmed_at='2025-01-31 18:29:59+00' where id=$1",[monthSale]);
await db.query("update stock_movements set created_at='2025-01-31 18:29:59+00' where reference_type='sales_order' and reference_id=$1",[monthSale]);
await db.exec('alter table public.sales_orders enable trigger all; alter table public.stock_movements enable trigger all; set role authenticated');
let january=(await db.query("select profit_loss_report('2025-01-01','2025-01-31') r")).rows[0].r;
let february=(await db.query("select profit_loss_report('2025-02-01','2025-02-28') r")).rows[0].r;
assert.equal(january.revenue,50);assert.equal(january.cogs,10);
assert.equal(february.revenue,0);assert.equal(february.cogs,0);
await db.exec('reset role');
await db.exec('alter table public.sales_orders disable trigger all; alter table public.stock_movements disable trigger all;');
await db.query("update sales_orders set confirmed_at='2025-01-31 18:30:00+00' where id=$1",[monthSale]);
await db.query("update stock_movements set created_at='2025-01-31 18:30:00+00' where reference_type='sales_order' and reference_id=$1",[monthSale]);
await db.exec('alter table public.sales_orders enable trigger all; alter table public.stock_movements enable trigger all; set role authenticated');
january=(await db.query("select profit_loss_report('2025-01-01','2025-01-31') r")).rows[0].r;
february=(await db.query("select profit_loss_report('2025-02-01','2025-02-28') r")).rows[0].r;
assert.equal(january.revenue,0);assert.equal(january.cogs,0);
assert.equal(february.revenue,50);assert.equal(february.cogs,10);

// An expense incurred in December but capitalized when production completes
// in January is reclassified in January. This intentionally makes January's
// operating-expense subtotal negative, rather than double-counting the cost.
await db.exec('reset role');
await db.exec('alter table public.expenses disable trigger all; alter table public.manufacturing_orders disable trigger all;');
await db.query("update expenses set expense_date='2025-12-31' where id=any($1::uuid[])",[[laborExpense,externalExpense]]);
await db.query("update manufacturing_orders set completed_at='2026-01-15 00:00:00+05:30' where id=$1",[external]);
await db.exec('alter table public.expenses enable trigger all; alter table public.manufacturing_orders enable trigger all; set role authenticated');
const capitalizationPeriod=(await db.query("select profit_loss_report('2026-01-01','2026-01-31') r")).rows[0].r;
assert.equal(capitalizationPeriod.recordedExpenses,0);
assert.equal(capitalizationPeriod.capitalizedExpenses,19);
assert.equal(capitalizationPeriod.operatingExpenses,-19);
assert.equal(capitalizationPeriod.netProfit,19);

// Explicit transfer selection must override FIFO without changing total inventory value.
const transferProduct=await product('MANUAL_TRANSFER');
await buy(transferProduct,10,10,'MANUAL-OLD');
await buy(transferProduct,20,30,'MANUAL-NEW');
const oldLot=await lot('MANUAL-OLD'),newLot=await lot('MANUAL-NEW');
const transferLine={product_id:transferProduct.id,quality_id:transferProduct.quality};
const moveSelected=(request,quantity,lot_allocations)=>db.query(
 "select create_stock_transfer_with_lots($1,$2,$3,$2,$4,$5::jsonb,'Manual selection') id",
 [request,center,loc,loc2,JSON.stringify([{...transferLine,quantity,lot_allocations}])]);
const transferBalance=async(locationId,lotId)=>Number((await db.query(
 'select coalesce(sum(available_quantity),0) qty from stock_lot_valuations() where location_id=$1 and lot_id=$2',
 [locationId,lotId])).rows[0].qty);
const selectedRequest=randomUUID(),beforeManualValue=await value();
const selectedTransfer=(await moveSelected(selectedRequest,5,[{lot_id:newLot,quantity:5}])).rows[0].id;
assert.equal(await transferBalance(loc,oldLot),10);
assert.equal(await transferBalance(loc,newLot),15);
assert.equal(await transferBalance(loc2,newLot),5);
assert.equal(Number((await db.query('select total_value from stock_transfers where id=$1',[selectedTransfer])).rows[0].total_value),150);
assert.equal(await value(),beforeManualValue);
await moveSelected(selectedRequest,5,[{lot_id:newLot,quantity:5}]);
assert.equal(await transferBalance(loc2,newLot),5);
const beforeInvalidTransfers=await n('stock_transfers'),beforeInvalidMoves=await n('stock_movements');
await assert.rejects(()=>moveSelected(randomUUID(),16,[{lot_id:newLot,quantity:16}]),/Insufficient selected lot stock/);
await assert.rejects(()=>moveSelected(randomUUID(),3,[{lot_id:oldLot,quantity:2}]),/quantities must equal/);
await assert.rejects(()=>moveSelected(randomUUID(),2,[{lot_id:oldLot,quantity:1},{lot_id:oldLot,quantity:1}]),/Duplicate selected lot/);
await assert.rejects(()=>moveSelected(randomUUID(),1,[{lot_id:randomUUID(),quantity:1}]),/Insufficient selected lot stock/);
assert.equal(await n('stock_transfers'),beforeInvalidTransfers);
assert.equal(await n('stock_movements'),beforeInvalidMoves);
const mixedTransfer=(await moveSelected(randomUUID(),6,[{lot_id:oldLot,quantity:2},{lot_id:newLot,quantity:4}])).rows[0].id;
assert.equal(Number((await db.query('select total_value from stock_transfers where id=$1',[mixedTransfer])).rows[0].total_value),140);
assert.equal(await transferBalance(loc2,oldLot),2);
assert.equal(await transferBalance(loc2,newLot),9);
assert.equal(await value(),beforeManualValue);
const fifoTransfer=randomUUID();
await db.query("select create_stock_transfer($1,$2,$3,$2,$4,$5::jsonb,'Automatic FIFO')",[fifoTransfer,center,loc,loc2,JSON.stringify([{...transferLine,quantity:1}])]);
assert.equal(await transferBalance(loc2,oldLot),3);
assert.equal(await transferBalance(loc2,newLot),9);
assert.equal(await value(),beforeManualValue);

// Exhausted lot identity remains traceable even for inventory-only users.
const exhaustedProduct=await product('EXHAUSTED_TRACE');
await buy(exhaustedProduct,2,11,'EXHAUSTED-TRACE');
const exhaustedLot=await lot('EXHAUSTED-TRACE');
await sell(exhaustedProduct,2,20);
assert.equal((await db.query('select * from stock_lot_valuations() where lot_id=$1',[exhaustedLot])).rows.length,0);
assert.equal((await db.query('select lot_number from inventory_lot_metadata() where lot_id=$1',[exhaustedLot])).rows[0].lot_number,'EXHAUSTED-TRACE');
await db.exec('reset role');
const savedPermissions=(await db.query('select permissions from profiles where id=$1',[admin])).rows[0].permissions;
await db.query("update profiles set permissions=array['dashboard','stock'] where id=$1",[admin]);
await db.exec('set role authenticated');
assert.equal((await db.query('select lot_number from inventory_lot_metadata() where lot_id=$1',[exhaustedLot])).rows[0].lot_number,'EXHAUSTED-TRACE');
await db.exec('reset role');
await db.query('update profiles set permissions=$2::text[] where id=$1',[admin,savedPermissions]);
await db.exec('set role authenticated');

// P&L permissions and center scoping are checked inside the database RPC.
await assert.rejects(()=>db.query("select profit_loss_report('2020-01-01','2099-12-31',$1)",[randomUUID()]),/Center access/);
await assert.rejects(()=>db.query('update manufacturing_cost_entries set amount=0 where order_id=$1',[order]),/permission denied|immutable/);
await db.exec('reset role');await assert.rejects(()=>db.query('update manufacturing_order_outputs set line_cost=0 where order_id=$1',[order]),/immutable/);
assert.equal((await db.query('select m.id from stock_movements m join stock_lot_allocations a on a.movement_id=m.id group by m.id having abs(sum(a.inventory_value))<>m.inventory_value')).rows.length,0);
await db.query("select set_config('test.user',$1,false)",[outsider]);await db.exec('set role authenticated');assert.equal((await db.query('select * from manufacturing_cost_entries')).rows.length,0);assert.equal((await report()).revenue,0);
assert.equal((await db.query('select * from inventory_lot_metadata()')).rows.length,0);
await db.exec('reset role');await db.query("select set_config('test.user','',false)");
await db.query("update profiles set permissions=array['dashboard'],role='center_user' where id=$1",[outsider]);await db.query("select set_config('test.user',$1,false)",[outsider]);await db.exec('set role authenticated');
await assert.rejects(()=>report(),/access|permission/i);
await db.close();console.log('PASS lot valuation, manufacturing absorption, sales returns/cancellations, return-cancellation guard, P&L reconciliation and tenant isolation.');
