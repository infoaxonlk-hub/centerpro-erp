import Link from "next/link";
import {requirePermission} from "@/lib/access";
import {moneyFormatter} from "@/lib/money";

type Relation<T> = T | T[] | null;
const one = <T,>(r: Relation<T>) => Array.isArray(r) ? r[0] ?? null : r;
type Move = {
  id:string; center_id:string; location_id:string; product_id:string;
  quality_id:string; movement_type:string; reference_type:string;
  reference_id:string; created_at:string;
  centers:Relation<{name:string}>; locations:Relation<{name:string}>;
  products:Relation<{name:string;unit_of_measure:string}>;
  product_qualities:Relation<{name:string}>;
};
type Allocation = {
  id:number; lot_id:string; quantity:number|string; inventory_value:number|string;
  stock_movements:Relation<Move>;
  purchase_lots:Relation<{lot_number:string;source_type:string}>;
};
type Lot = {
  id:string; number:string; product:string; quality:string; unit:string;
  quantity:number; value:number; origin:string;
  locations:Map<string,{name:string;quantity:number;value:number}>;
};
const qty = (n:number) => n.toLocaleString("en-LK",{maximumFractionDigits:3});
const money = (n:number) => moneyFormatter.format(n);
const labels:Record<string,string> = {
  purchase_order:"Purchase receipt",sales_order:"Sale",stock_transfer:"Internal transfer",
  manufacturing_order:"Manufacturing",packing_run:"Packing",stock_adjustment:"Stock adjustment",
  stock_scrap:"Scrap",sales_return:"Sales return",purchase_return:"Purchase return",
  sale_cancellation:"Sale cancellation",purchase_cancellation:"Purchase cancellation",
};
const columns = "id,lot_id,quantity,inventory_value,purchase_lots(lot_number,source_type),stock_movements!inner(id,center_id,location_id,product_id,quality_id,movement_type,reference_type,reference_id,created_at,centers(name),locations(name),products(name,unit_of_measure),product_qualities(name))";

export default async function InventoryLotsPage({searchParams}:{searchParams:Promise<{q?:string;lot?:string;status?:string;page?:string}>}){
  const {supabase:s,profile}=await requirePermission("stock","inventory");
  const params=await searchParams;
  const q=typeof params.q==="string"?params.q.trim().slice(0,100):"";
  const selected=typeof params.lot==="string"&&/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(params.lot)?params.lot:null;
  const status=params.status==="available"||params.status==="consumed"?params.status:"all";
  const page=Math.max(1,Math.min(100000,Number.parseInt(String(params.page??"1"),10)||1));
  const pageSize=30;
  // User-scoped client and existing RLS are authoritative for center and tenant access.
  // No service role, writes, or reconstruction from receipt quantities.
  const allocations:Allocation[]=[];
  for(let offset=0;;offset+=500){
    let query=s.from("stock_lot_allocations").select(columns).not("lot_id","is",null)
      .eq("stock_movements.organization_id",profile.organization_id).order("id");
    if(selected)query=query.eq("lot_id",selected);
    const {data,error}=await query.range(offset,offset+499);
    if(error)throw new Error("Lot movements could not be loaded: "+error.message);
    allocations.push(...(data??[]) as unknown as Allocation[]);
    if((data??[]).length<500)break;
  }
  // The stock RPC can resolve current lot labels even without purchase permissions.
  const names=new Map<string,string>();
  for(let offset=0;;offset+=500){
    const {data,error}=await s.rpc("stock_lot_valuations").range(offset,offset+499);
    if(error)throw new Error("Lot balances could not be loaded: "+error.message);
    for(const row of data??[])if(row.lot_id)names.set(row.lot_id,row.lot_number);
    if((data??[]).length<500)break;
  }
  const lots=new Map<string,Lot>();
  for(const a of allocations){
    const m=one(a.stock_movements);
    if(!m||!a.lot_id)continue;
    const meta=one(a.purchase_lots),product=one(m.products);
    const lot=lots.get(a.lot_id)??{
      id:a.lot_id,number:meta?.lot_number??names.get(a.lot_id)??a.lot_id,
      product:product?.name??"Product",quality:one(m.product_qualities)?.name??"",
      unit:product?.unit_of_measure??"unit",quantity:0,value:0,
      origin:meta?.source_type??"Unknown",locations:new Map(),
    };
    const location=lot.locations.get(m.location_id)??{
      name:[one(m.centers)?.name,one(m.locations)?.name].filter(Boolean).join(" / "),
      quantity:0,value:0,
    };
    location.quantity+=Number(a.quantity);location.value+=Number(a.inventory_value);
    lot.quantity+=Number(a.quantity);lot.value+=Number(a.inventory_value);
    lot.locations.set(m.location_id,location);lots.set(a.lot_id,lot);
  }
  const back="/dashboard/stock/lots";
  if(selected){
    const lot=lots.get(selected);
    if(!lot)return <><div className="page-heading"><h1>Lot unavailable</h1><Link className="ghost" href={back}>All lots</Link></div><p className="panel">No accessible movements for this lot.</p></>;
    const rows=allocations.slice().sort((a,b)=>(one(b.stock_movements)?.created_at??"").localeCompare(one(a.stock_movements)?.created_at??"")||b.id-a.id);
    return <>
      <div className="page-heading"><div><span className="eyebrow dark">INVENTORY / LOT TRACEABILITY</span><h1>{lot.number}</h1><p>{lot.product} · {lot.quality}</p></div><Link className="ghost" href={back}>All lots</Link></div>
      <section className="panel"><h2>Current balance</h2><p>{qty(lot.quantity)} {lot.unit} · {money(lot.value)} · Accessible locations only</p></section>
      <section className="panel table-panel cp-responsive-table"><h2>Locations</h2><table><thead><tr><th>Location</th><th className="number">On hand</th><th className="number">Stock value</th></tr></thead><tbody>{[...lot.locations.entries()].map(([id,l])=><tr key={id}><td data-label="Location" className="cp-record-primary">{l.name}</td><td data-label="On hand" className="number">{qty(l.quantity)} {lot.unit}</td><td data-label="Stock value" className="number">{money(l.value)}</td></tr>)}</tbody></table></section>
      <section className="panel table-panel cp-responsive-table"><h2>Transaction history</h2><p>Signed allocations from posted stock movements; a transfer has an outbound and inbound entry.</p><table><thead><tr><th>Date</th><th>Operation</th><th>Location</th><th>Reference</th><th className="number">Quantity</th><th className="number">Stock value</th></tr></thead><tbody>{rows.map(a=>{
        const m=one(a.stock_movements);if(!m)return null;
        return <tr key={a.id}><td data-label="Date">{new Date(m.created_at).toLocaleString("en-GB",{timeZone:"Asia/Colombo"})}</td><td data-label="Operation" className="cp-record-primary">{labels[m.reference_type]??m.reference_type} · {m.movement_type.replaceAll("_"," ")}</td><td data-label="Location">{one(m.locations)?.name}</td><td data-label="Reference">{m.reference_id}</td><td data-label="Quantity" className="number">{qty(Number(a.quantity))} {lot.unit}</td><td data-label="Stock value" className="number">{money(Number(a.inventory_value))}</td></tr>;
      })}</tbody></table></section>
    </>;
  }
  const term=q.toLowerCase();
  const filtered=[...lots.values()].filter(l=>(!term||[l.number,l.product,l.quality].some(x=>x.toLowerCase().includes(term)))&&(status==="all"||(status==="available"?l.quantity>0.000001:Math.abs(l.quantity)<0.000001))).sort((a,b)=>a.number.localeCompare(b.number));
  const href=(p:number)=>back+"?"+new URLSearchParams({q,status,page:String(p)}).toString();
  return <>
    <div className="page-heading"><div><span className="eyebrow dark">INVENTORY</span><h1>Lots &amp; Traceability</h1><p>Review tracked lot balances and posted stock movements in accessible locations.</p></div><Link className="ghost" href="/dashboard/stock">Stock explorer</Link></div>
    <form method="get" className="panel cp-filter-panel"><label>Search lot or product<input name="q" defaultValue={q} placeholder="Lot number or product" maxLength={100}/></label><label>Status<select name="status" defaultValue={status}><option value="all">All lots</option><option value="available">Available</option><option value="consumed">Zero balance</option></select></label><button className="primary">Apply filters</button><Link className="ghost" href={back}>Clear</Link></form>
    <section className="panel table-panel cp-responsive-table"><h2>Tracked lots</h2><p>{filtered.length} lots · Balances are scoped to accessible locations. Unassigned stock is not a numbered lot.</p>
      <table><thead><tr><th>Lot number</th><th>Product</th><th>Quality</th><th className="number">On hand</th><th className="number">Stock value</th></tr></thead><tbody>{filtered.slice((page-1)*pageSize,page*pageSize).map(l=><tr key={l.id}><td data-label="Lot" className="cp-record-primary"><Link href={back+"?lot="+encodeURIComponent(l.id)}><strong>{l.number}</strong></Link></td><td data-label="Product">{l.product}</td><td data-label="Quality">{l.quality}</td><td data-label="On hand" className="number">{qty(l.quantity)} {l.unit}</td><td data-label="Stock value" className="number">{money(l.value)}</td></tr>)}{!filtered.length&&<tr><td colSpan={5} className="table-empty">No matching lots.</td></tr>}</tbody></table>
      <nav className="lot-receipt-pagination" aria-label="Lot pages">{page>1&&<Link className="ghost" href={href(page-1)}>Previous</Link>}{page*pageSize<filtered.length&&<Link className="ghost" href={href(page+1)}>Next</Link>}</nav>
    </section>
  </>;
}
