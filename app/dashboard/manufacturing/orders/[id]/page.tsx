import {moneyFormatter} from "@/lib/money";
import {BomManufacturingOrderForm,type BomOrderDraft} from "../../bom-order-form";
import {BomOrderReview} from "../../bom-order-review";
import {ProductionCostBreakdown} from "../../production-cost-breakdown";
import Link from "next/link";
import {ArrowUpRight} from "lucide-react";
import {notFound} from "next/navigation";
import {requirePermission} from "@/lib/access";
import {ManufacturingOrderForm,type ManufacturingDraft} from "../../manufacturing-order-form";
import {loadManufacturingOptions,loadManufacturingBoms} from "../../data";
import "../../manufacturing.css";
type Order=Omit<ManufacturingDraft,"manufacturing_order_outputs"|"process_type">&{process_type:"milling"|"drying"|"packing";valuation_method:string|null;status:string;material_cost:number|string;operation_cost:number|string;total_cost:number|string;manufacturing_order_outputs:(ManufacturingDraft["manufacturing_order_outputs"][number]&{lot_number:string;unit_of_measure:string;cost_share_percent:number|string;line_cost:number|string;unit_cost:number|string})[]};
export default async function ManufacturingOrderPage({params}:{params:Promise<{id:string}>}){
 const{id}=await params;if(!/^[a-f0-9-]{36}$/i.test(id))notFound();
 const{supabase,profile}=await requirePermission("manufacturing","manufacturing");
 const{data,error}=await supabase.from("manufacturing_orders").select("*,manufacturing_order_inputs(*),manufacturing_order_outputs(*),manufacturing_order_operations(*)").eq("id",id).eq("organization_id",profile.organization_id).maybeSingle();
 if(error)throw new Error("Production order could not be loaded: "+error.message);if(!data)notFound();
 const order=data as Order;
 const bomOrder=data.bom_snapshot?data as unknown as BomOrderDraft:null;
 const {data:costEntries,error:costError}=await supabase.from("manufacturing_cost_entries").select("*").eq("order_id",id).order("created_at").order("id");if(costError)throw new Error(costError.message);
 const lotIds=[...new Set((costEntries??[]).flatMap(e=>(e.snapshot?.allocations??[]).map((a:{lot_id:string|null})=>a.lot_id).filter((id:unknown):id is string=>typeof id==='string')))];
 const lotNumbers:Record<string,string>={};
 // Resolve immutable lot identities, including exhausted lots, through existing tenant RLS.
 for(let offset=0;offset<lotIds.length;offset+=100){
  const {data:names,error:namesError}=await supabase.from('purchase_lots').select('id,lot_number').eq('organization_id',profile.organization_id).in('id',lotIds.slice(offset,offset+100));
  if(namesError)throw new Error(namesError.message);
  for(const lot of names??[])lotNumbers[lot.id]=lot.lot_number;
 }
 if(order.status==="draft"&&bomOrder)return <BomManufacturingOrderForm initialProcess={order.process_type} initialOrder={bomOrder} boms={await loadManufacturingBoms(supabase,profile.organization_id)} {...await loadManufacturingOptions(supabase,profile.organization_id)}/>;
 if(order.status==="draft"&&order.process_type==="drying")notFound();
 if(order.status==="draft")return <ManufacturingOrderForm initialProcess={order.process_type==="packing"?"packing":"milling"} initialOrder={order as ManufacturingDraft} {...await loadManufacturingOptions(supabase,profile.organization_id)}/>;
 const outputProductIds=[...new Set([...order.manufacturing_order_outputs,...order.manufacturing_order_inputs].map(row=>row.product_id).filter((id):id is string=>typeof id==="string"&&id.length>0))];
 const outputProducts=new Map<string,{name:string;code:string;tracks_sacks:boolean|null}>();
 for(let offset=0;offset<outputProductIds.length;offset+=100){
  const {data:products,error:productError}=await supabase.from("products").select("id,name,code,tracks_sacks").eq("organization_id",profile.organization_id).in("id",outputProductIds.slice(offset,offset+100));
  if(productError)throw new Error("Output products could not be loaded: "+productError.message);
  for(const product of products??[])outputProducts.set(product.id,{name:product.name,code:product.code??"",tracks_sacks:product.tracks_sacks});
 }
 return <div className="manufacturing-page"><div className="page-heading"><div><span className="eyebrow dark">{order.process_type==='packing'?'PACKING ORDER':order.process_type==='drying'?'DRYING ORDER':'MILLING ORDER'} · {order.status}</span><h1>{order.order_number}</h1><p>{order.process_type} · {order.order_date}</p></div><Link className="ghost" href="/dashboard/manufacturing">Production orders</Link></div><section className="panel mo-review-panel"><header className="mo-review-heading"><h2>Production cost</h2></header><div className="mo-review-metrics"><div><small>Materials</small><strong>{moneyFormatter.format(Number(order.material_cost))}</strong></div><div><small>Operations</small><strong>{moneyFormatter.format(Number(order.operation_cost))}</strong></div><div className="mo-review-metric-total"><small>Total production cost</small><strong>{moneyFormatter.format(Number(order.total_cost))}</strong></div></div></section>{bomOrder&&<BomOrderReview order={bomOrder}/>}<ProductionCostBreakdown entries={costEntries??[]} outputs={order.manufacturing_order_outputs} method={order.valuation_method} lotNumbers={lotNumbers} productNames={Object.fromEntries([...outputProducts].map(([id,p])=>[id,p.name]))} inputNames={Object.fromEntries(order.manufacturing_order_inputs.flatMap(i=>i.product_id&&outputProducts.has(i.product_id)?[[i.id,outputProducts.get(i.product_id)!.name]]:[]))}/><section className="panel produced-lots-panel"><h2>Produced lots</h2><p className="produced-lots-description">Original output quantities. Open the stock link to check current availability.</p><div className="produced-lots-list">{order.manufacturing_order_outputs.map(row=>{
 const product=row.product_id?outputProducts.get(row.product_id):undefined;
 const name=product?.name??"Product unavailable";
 return <article className="produced-lot-row" key={row.id}><div className="produced-lot-identity"><strong>{name}</strong><small>{row.lot_number||"No posted lot"}</small></div><div className="produced-lot-quantity"><strong>{Number(row.quantity).toLocaleString("en-LK",{maximumFractionDigits:3})} {row.unit_of_measure}</strong>{(product?.tracks_sacks||Number(row.sack_count)>0)&&<small>{row.sack_count??0} sacks</small>}</div>{row.product_id&&<Link className="produced-lot-link" href={"/dashboard/stock?product="+row.product_id} aria-label={"View current stock for "+name} title="View current stock"><ArrowUpRight size={18} aria-hidden="true"/></Link>}</article>;
 })}{!order.manufacturing_order_outputs.length&&<p className="produced-lots-description">No produced lots recorded.</p>}</div></section></div>;
}
