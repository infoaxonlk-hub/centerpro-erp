import {moneyFormatter} from "@/lib/money";
import {ChevronDown,Layers} from "lucide-react";
type Allocation={lot_id:string|null;quantity:number|string;value:number|string};
type Entry={snapshot?:{allocations?:Allocation[]};id:string;kind:string;amount:number|string;quantity:number|string|null;rate:number|string|null;source:string;expense_id:string|null;stock_movement_id:string|null;input_id:string|null};
type Output={id:string;product_id?:string;unit_of_measure?:string;lot_number:string|null;quantity:number|string;cost_share_percent:number|string;line_cost:number|string;unit_cost:number|string};
const money=(n:number|string|null)=>moneyFormatter.format(Number(n??0));
const qty=(n:number|string)=>Number(n).toLocaleString('en-LK',{maximumFractionDigits:3});
const label=(s:string)=>s.replaceAll('_',' ');
export function ProductionCostBreakdown({entries,outputs,method,lotNumbers={},productNames={},inputNames={}}:{entries:Entry[];outputs:Output[];method:string|null;lotNumbers?:Record<string,string>;productNames?:Record<string,string>;inputNames?:Record<string,string>}){
 return <section className="panel mo-review-panel">
  <header className="mo-review-heading"><div><h2>Cost allocation</h2><small>{method?label(method):'Historical costing snapshot'}</small></div></header>
  <div className="mo-review-group"><h3><Layers size={16}/> Cost entries</h3>
   {entries.map(e=><article className="mo-cost-entry" key={e.id}><div className="mo-cost-entry-head"><div className="mo-review-identity"><strong>{e.input_id&&inputNames[e.input_id]?inputNames[e.input_id]:label(e.kind)}</strong><small>{label(e.source)}{e.quantity!==null?' · '+qty(e.quantity)+' × '+money(e.rate):''}</small></div><strong className="mo-cost-amount">{money(e.amount)}</strong></div>
   {!!e.snapshot?.allocations?.length&&<div className="mo-cost-lots"><div className="mo-cost-lot-row mo-cost-lot-head"><span>Consumed lot</span><span>Qty</span><span>Value (LKR)</span></div>{e.snapshot.allocations.map((a,index)=><div className="mo-cost-lot-row" key={index}><span>{a.lot_id?lotNumbers[a.lot_id]??a.lot_id:'Unassigned / Legacy'}</span><strong>{qty(Math.abs(Number(a.quantity)))}</strong><span>{Math.abs(Number(a.value)).toLocaleString('en-LK',{minimumFractionDigits:2,maximumFractionDigits:6})}</span></div>)}</div>}
   <details className="mo-review-more"><summary>Audit details <ChevronDown size={13}/></summary><small>{e.expense_id?'Expense '+e.expense_id+' · reclassified into stock once':e.stock_movement_id?'Stock movement '+e.stock_movement_id:'Conversion accrual · no cash, payable or GL journal created'}</small></details></article>)}
   {!entries.length&&<small>No recorded cost entries.</small>}
  </div>
  <div className="mo-review-group"><h3>Output costs</h3>{outputs.map(o=><article className="mo-review-record" key={o.id}><div className="mo-review-identity"><strong>{o.product_id&&productNames[o.product_id]?productNames[o.product_id]:'Output'}</strong><small>{o.lot_number??'Historical output'} · {qty(o.quantity)} {o.unit_of_measure??'units'}</small><small>{Number(o.cost_share_percent)>0?qty(o.cost_share_percent)+'% configured share':'Proportional quantity / packed-weight allocation'}</small></div><div className="mo-review-cell"><small>Unit cost</small><strong>{money(o.unit_cost)}</strong></div><div className="mo-review-cell"><small>Allocated cost</small><strong>{money(o.line_cost)}</strong></div></article>)}</div>
  <details className="mo-review-more mo-cost-note"><summary>Costing notes <ChevronDown size={13}/></summary><small>Posted lot allocations and output costs are immutable. No retrospective revaluation. Output costs are capitalized into inventory and become COGS as stock is sold.</small></details>
 </section>;
}
