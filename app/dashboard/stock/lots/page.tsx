import Link from "next/link";
import {ReceiptText,Boxes} from "lucide-react";
import {requirePermission} from "@/lib/access";
import {moneyFormatter} from "@/lib/money";
import "./lots.css";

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
  id:number; lot_id:string|null; quantity:number|string; inventory_value:number|string;
  stock_movements:Relation<Move>;
};
type Lot = {
  id:string; number:string; product:string; quality:string; unit:string;
  quantity:number; value:number; origin:string; createdAt:string;
  locations:Map<string,{name:string;centerId:string;centerName:string;quantity:number;value:number}>;
};
const qty = (n:number) => n.toLocaleString("en-LK",{maximumFractionDigits:3});
const money = (n:number) => moneyFormatter.format(n);
const labels:Record<string,string> = {
  purchase_order:"Purchase receipt",sales_order:"Sale",stock_transfer:"Internal transfer",
  manufacturing_order:"Manufacturing",packing_run:"Packing",stock_adjustment:"Stock adjustment",
  stock_scrap:"Scrap",sales_return:"Sales return",purchase_return:"Purchase return",
  sale_cancellation:"Sale cancellation",purchase_cancellation:"Purchase cancellation",
};
const columns = "id,lot_id,quantity,inventory_value,stock_movements!inner(id,center_id,location_id,product_id,quality_id,movement_type,reference_type,reference_id,created_at,centers(name),locations(name),products(name,unit_of_measure),product_qualities(name))";

export default async function InventoryLotsPage({searchParams}:{searchParams:Promise<{q?:string;lot?:string;status?:string;page?:string;center?:string;location?:string;origin?:string;from?:string;to?:string;kind?:string}>}){
  const {supabase:s,profile,business}=await requirePermission("stock","inventory");
  const financial=profile.permissions.includes("payment_reports");
  const canPurchase=profile.permissions.includes("purchases")&&business.enabledModules.includes("purchases");
  const canSale=profile.permissions.includes("sales")&&business.enabledModules.includes("sales");
  const canManufacture=profile.permissions.includes("manufacturing")&&business.enabledModules.includes("manufacturing");
  const params=await searchParams;
  const q=typeof params.q==="string"?params.q.trim().slice(0,100):"";
  const selected=typeof params.lot==="string"&&/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(params.lot)?params.lot:null;
  const status=params.status==="available"||params.status==="consumed"?params.status:"all";
  const page=Math.max(1,Math.min(100000,Number.parseInt(String(params.page??"1"),10)||1));
  const pageSize=30;
  const centerFilter=typeof params.center==="string"?params.center:"";
  const locationFilter=typeof params.location==="string"?params.location:"";
  const originFilter=typeof params.origin==="string"?params.origin:"";
  const date=(value:unknown)=>typeof value==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(value)&&Number.isFinite(Date.parse(value+"T00:00:00+05:30"))?value:"";
  const from=date(params.from),to=date(params.to);
  const kind=typeof params.kind==="string"&&Object.prototype.hasOwnProperty.call(labels,params.kind)?params.kind:"";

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
  // Includes historical lots with zero remaining stock, without purchase access.
  const metadata=new Map<string,{number:string;origin:string;createdAt:string}>();
  for(let offset=0;;offset+=500){
    const {data,error}=await s.rpc("inventory_lot_metadata").range(offset,offset+499);
    if(error)throw new Error("Lot metadata could not be loaded: "+error.message);
    for(const row of data??[])metadata.set(row.lot_id,{number:row.lot_number,origin:row.source_type,createdAt:row.created_at});
    if((data??[]).length<500)break;
  }
  const lots=new Map<string,Lot>();
  for(const a of allocations){
    const m=one(a.stock_movements);
    if(!m||!a.lot_id)continue;
    const meta=metadata.get(a.lot_id),product=one(m.products);
    const lot=lots.get(a.lot_id)??{
      id:a.lot_id,number:meta?.number??a.lot_id,
      product:product?.name??"Product",quality:one(m.product_qualities)?.name??"",
      unit:product?.unit_of_measure??"unit",quantity:0,value:0,
      origin:meta?.origin??"Unknown",createdAt:meta?.createdAt??m.created_at,locations:new Map(),
    };
    const location=lot.locations.get(m.location_id)??{
      name:[one(m.centers)?.name,one(m.locations)?.name].filter(Boolean).join(" / "),centerId:m.center_id,centerName:one(m.centers)?.name??"",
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
    const referenceTypes=[
      {types:["purchase_order"],table:"purchase_orders",number:"po_number",path:"/dashboard/purchases/",allowed:canPurchase},
      {types:["sales_order"],table:"sales_orders",number:"sale_number",path:"/dashboard/sales/",allowed:canSale},
      {types:["manufacturing_order","packing_run"],table:"manufacturing_orders",number:"order_number",path:"/dashboard/manufacturing/orders/",allowed:canManufacture},
      {types:["stock_transfer"],table:"stock_transfers",number:"transfer_number",path:"/dashboard/stock/transfers?transfer=",allowed:true},
      {types:["stock_scrap"],table:"stock_scraps",number:"scrap_number",path:"/dashboard/stock/scrap",allowed:true},
    ];
    const documents=new Map<string,{label:string;href:string}>();
    for(const spec of referenceTypes){
      if(!spec.allowed)continue;
      const ids=[...new Set(rows.map(a=>one(a.stock_movements)).filter(m=>m&&spec.types.includes(m.reference_type)).map(m=>m!.reference_id))];
      for(let offset=0;offset<ids.length;offset+=100){
        const {data,error}=await s.from(spec.table).select("id,"+spec.number).eq("organization_id",profile.organization_id).in("id",ids.slice(offset,offset+100));
        if(error)throw new Error("Lot documents could not be loaded: "+error.message);
        for(const d of (data??[]) as unknown as Record<string,string>[])documents.set(d.id,{label:d[spec.number],href:spec.path+(spec.table==="stock_scraps"?"":d.id)});
      }
    }
    // Actual manufacturing allocations, not planned BoM quantities or input.lot_id
    // (which is null when automatic FIFO consumed several source lots).
    const productionIds=[...new Set(rows.map(a=>one(a.stock_movements)).filter(m=>m&&["manufacturing_order","packing_run"].includes(m.reference_type)).map(m=>m!.reference_id))];
    const related:Allocation[]=[];
    for(let start=0;start<productionIds.length;start+=50){
      for(let offset=0;;offset+=500){
        const {data,error}=await s.from("stock_lot_allocations").select(columns)
          .eq("stock_movements.organization_id",profile.organization_id)
          .in("stock_movements.reference_id",productionIds.slice(start,start+50))
          .in("stock_movements.reference_type",["manufacturing_order","packing_run"]).order("id").range(offset,offset+499);
        if(error)throw new Error("Production lineage could not be loaded: "+error.message);
        related.push(...(data??[]) as unknown as Allocation[]);
        if((data??[]).length<500)break;
      }
    }
    const receipts=canPurchase?await s.from("purchase_lot_receipts").select("id,purchase_id,received_at,received_quantity,unit_of_measure,unit_purchase_price,purchase_orders(po_number,status),centers(name),locations(name)").eq("organization_id",profile.organization_id).eq("lot_id",selected).order("received_at").order("id").limit(1000):null;
    if(receipts?.error)throw new Error("Lot receipts could not be loaded: "+receipts.error.message);
    return <div className="lot-workspace">
      <div className="page-heading"><div><span className="eyebrow dark">INVENTORY / LOT TRACEABILITY</span><h1>{lot.number}</h1><p>{lot.product} · {lot.quality} · {lot.origin.replaceAll("_"," ")} · Created {new Date(lot.createdAt).toLocaleDateString("en-GB",{timeZone:"Asia/Colombo"})}</p></div><Link className="ghost" href={back}>All lots</Link></div>
      <section className="panel lot-summary" aria-label="Lot balance"><div><small>On hand</small><strong>{qty(lot.quantity)} {lot.unit}</strong></div>{financial&&<div><small>Stock value</small><strong>{money(lot.value)}</strong></div>}<div><small>Locations with stock</small><strong>{[...lot.locations.values()].filter(l=>l.quantity>0.000001).length}</strong></div><div><small>Status</small><strong>{lot.quantity>0.000001?"Available":Math.abs(lot.quantity)<0.000001?"Zero balance":"Check balance"}</strong></div></section>
      <section className="panel table-panel cp-responsive-table lot-section"><div className="lot-section-head"><div><h2>Locations</h2><p>Balances at accessible locations</p></div></div><table><thead><tr><th>Location</th><th className="number">On hand</th>{financial&&<th className="number">Stock value</th>}</tr></thead><tbody>{[...lot.locations.entries()].map(([id,l])=><tr key={id}><td data-label="Location" className="cp-record-primary">{l.name}</td><td data-label="On hand" className="number">{qty(l.quantity)} {lot.unit}</td>{financial&&<td data-label="Stock value" className="number">{money(l.value)}</td>}</tr>)}</tbody></table></section>
      {canPurchase&&<section className="panel table-panel cp-responsive-table lot-section"><div className="lot-section-head"><div><h2>Original purchase receipts</h2><p>Received quantities, not current stock.</p></div></div><table><thead><tr><th>Purchase</th><th>Location</th><th>Received</th><th className="number">Quantity</th>{financial&&<th className="number">Unit price</th>}</tr></thead><tbody>{(receipts?.data??[]).map(r=><tr key={r.id}><td data-label="Purchase" className="cp-record-primary"><Link href={"/dashboard/purchases/"+r.purchase_id}>{one(r.purchase_orders)?.po_number??r.purchase_id}</Link><small>{one(r.purchase_orders)?.status}</small></td><td data-label="Location">{one(r.centers)?.name} / {one(r.locations)?.name}</td><td data-label="Received">{new Date(r.received_at).toLocaleString("en-GB",{timeZone:"Asia/Colombo"})}</td><td data-label="Quantity" className="number">{qty(Number(r.received_quantity))} {r.unit_of_measure}</td>{financial&&<td data-label="Unit price" className="number">{money(Number(r.unit_purchase_price))}</td>}</tr>)}{!(receipts?.data??[]).length&&<tr><td colSpan={financial?5:4}>No accessible purchase receipts.</td></tr>}</tbody></table>{(receipts?.data??[]).length===1000&&<p>Showing the first 1,000 receipts.</p>}</section>}
      {productionIds.length>0&&<section className="panel table-panel cp-responsive-table lot-section"><div className="lot-section-head"><div><h2>Manufacturing traceability</h2><p>Open a related lot to follow production inputs and outputs.</p></div></div>
        {productionIds.map(id=><div key={id} className="lot-production-group"><h3>{documents.has(id)?<Link href={documents.get(id)!.href}>{documents.get(id)!.label}</Link>:"Production "+id}</h3><table><thead><tr><th>Direction</th><th>Product</th><th>Lot</th><th>Location</th><th className="number">Quantity</th></tr></thead><tbody>{related.filter(a=>one(a.stock_movements)?.reference_id===id).map(a=>{
          const m=one(a.stock_movements);if(!m)return null;const p=one(m.products);
          return <tr key={a.id}><td data-label="Direction">{Number(a.quantity)<0?"Input":"Output"}</td><td data-label="Product">{p?.name}</td><td data-label="Lot" className="cp-record-primary">{a.lot_id?<Link href={back+"?lot="+encodeURIComponent(a.lot_id)}>{metadata.get(a.lot_id)?.number??a.lot_id}{a.lot_id===selected?" (current)":""}</Link>:"Unassigned / Legacy"}</td><td data-label="Location">{one(m.locations)?.name}</td><td data-label="Quantity" className="number">{qty(Math.abs(Number(a.quantity)))} {p?.unit_of_measure}</td></tr>;
        })}</tbody></table></div>)}
      </section>}
      <section className="panel table-panel cp-responsive-table lot-section"><div className="lot-section-head"><div><h2>Transaction history</h2><p>Posted stock movements, including transfer in and out.</p></div></div><form method="get" className="lot-filter lot-history-filter"><input type="hidden" name="lot" value={selected}/><div className="lot-quick-filters"><label>Transaction type<select name="kind" defaultValue={kind}><option value="">All transactions</option>{Object.entries(labels).filter(([key])=>rows.some(a=>one(a.stock_movements)?.reference_type===key)).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label><div className="lot-filter-actions"><button className="primary">Apply</button><Link className="ghost" href={back+"?lot="+selected}>Clear</Link></div></div></form><table><thead><tr><th>Date</th><th>Operation</th><th>Location</th><th>Reference</th><th className="number">Quantity</th>{financial&&<th className="number">Stock value</th>}</tr></thead><tbody>{rows.filter(a=>!kind||one(a.stock_movements)?.reference_type===kind).map(a=>{
        const m=one(a.stock_movements);if(!m)return null;
        return <tr key={a.id}><td data-label="Date">{new Date(m.created_at).toLocaleString("en-GB",{timeZone:"Asia/Colombo"})}</td><td data-label="Operation" className="cp-record-primary">{labels[m.reference_type]??m.reference_type} · {m.movement_type.replaceAll("_"," ")}</td><td data-label="Location">{one(m.locations)?.name}</td><td data-label="Reference">{documents.has(m.reference_id)?<Link href={documents.get(m.reference_id)!.href}>{documents.get(m.reference_id)!.label}</Link>:m.reference_id}</td><td data-label="Quantity" className="number">{qty(Number(a.quantity))} {lot.unit}</td>{financial&&<td data-label="Stock value" className="number">{money(Number(a.inventory_value))}</td>}</tr>;
      })}</tbody></table></section>
    </div>;
  }
  const term=q.toLowerCase();
  const centerOptions=new Map<string,string>(),locationOptions=new Map<string,string>(),originOptions=new Set<string>();
  for(const l of lots.values()){
    originOptions.add(l.origin);
    for(const [id,loc] of l.locations){centerOptions.set(loc.centerId,loc.centerName);if(!centerFilter||loc.centerId===centerFilter)locationOptions.set(id,loc.name);}
  }
  const filtered=[...lots.values()].filter(l=>{
    if(term&&![l.number,l.product,l.quality].some(x=>x.toLowerCase().includes(term)))return false;
    if(originFilter&&l.origin!==originFilter)return false;
    const created=Date.parse(l.createdAt);
    if(from&&created<Date.parse(from+"T00:00:00+05:30"))return false;
    if(to&&created>Date.parse(to+"T23:59:59.999+05:30"))return false;
    const scoped=[...l.locations.entries()].filter(([id,loc])=>(!centerFilter||loc.centerId===centerFilter)&&(!locationFilter||id===locationFilter));
    if(!scoped.length)return false;
    const quantity=scoped.reduce((sum,[,loc])=>sum+loc.quantity,0);
    return status==="all"||(status==="available"?quantity>0.000001:Math.abs(quantity)<0.000001);
  }).map(l=>{
    const scoped=[...l.locations.entries()].filter(([id,loc])=>(!centerFilter||loc.centerId===centerFilter)&&(!locationFilter||id===locationFilter));
    return {...l,quantity:scoped.reduce((sum,[,loc])=>sum+loc.quantity,0),value:scoped.reduce((sum,[,loc])=>sum+loc.value,0)};
  }).sort((a,b)=>b.createdAt.localeCompare(a.createdAt)||a.number.localeCompare(b.number));
  const href=(p:number)=>back+"?"+new URLSearchParams({q,status,center:centerFilter,location:locationFilter,origin:originFilter,from,to,page:String(p)}).toString();
  return <div className="lot-workspace">
    <div className="page-heading"><div><span className="eyebrow dark">INVENTORY</span><h1>Lots &amp; Traceability</h1><p>Review tracked lot balances and posted stock movements in accessible locations.</p></div><div className="heading-actions lot-heading-actions">{canPurchase&&<Link className="ghost" href="/dashboard/stock/lots/receipts" aria-label="Lot receipts" title="Lot receipts"><ReceiptText size={18} aria-hidden="true"/><span className="lot-action-label">Lot receipts</span></Link>}<Link className="ghost" href="/dashboard/stock" aria-label="Stock explorer" title="Stock explorer"><Boxes size={18} aria-hidden="true"/><span className="lot-action-label">Stock explorer</span></Link></div></div>
    <form method="get" className="panel cp-filter-panel lot-filter"><div className="lot-quick-filters"><label className="lot-search-field">Search lot or product<input name="q" defaultValue={q} placeholder="Lot number or product" maxLength={100}/></label><label>Status<select name="status" defaultValue={status}><option value="all">All lots</option><option value="available">Available</option><option value="consumed">Zero balance</option></select></label><div className="lot-filter-actions"><button className="primary" type="submit">Search</button><Link className="ghost" href={back}>Clear</Link></div></div><details className="cp-filter-details" open={Boolean(centerFilter||locationFilter||originFilter||from||to)}><summary>More filters{[centerFilter,locationFilter,originFilter,from,to].filter(Boolean).length>0&&<span className="cp-filter-count">{[centerFilter,locationFilter,originFilter,from,to].filter(Boolean).length}</span>}</summary><div className="cp-filter-fields lot-extra-fields"><label>Center<select name="center" defaultValue={centerFilter}><option value="">All centers</option>{[...centerOptions.entries()].map(([id,name])=><option key={id} value={id}>{name}</option>)}</select></label><label>Location<select name="location" defaultValue={locationFilter}><option value="">All locations</option>{[...locationOptions.entries()].map(([id,name])=><option key={id} value={id}>{name}</option>)}</select></label><label>Origin<select name="origin" defaultValue={originFilter}><option value="">All origins</option>{[...originOptions].sort().map(origin=><option key={origin} value={origin}>{origin.replaceAll("_"," ")}</option>)}</select></label><label>Created from<input type="date" name="from" defaultValue={from}/></label><label>Created to<input type="date" name="to" defaultValue={to}/></label><div className="cp-filter-actions lot-filter-actions"><button className="primary" type="submit">Apply filters</button></div></div></details></form>
    <section className="panel table-panel cp-responsive-table lot-section"><div className="lot-section-head"><div><h2>Tracked lots</h2><p>Balances reflect selected accessible locations.</p></div><span className="lot-count">{filtered.length} {filtered.length===1?"lot":"lots"}</span></div>
      <table><thead><tr><th>Lot number</th><th>Product</th><th>Quality</th><th>Origin</th><th>Created</th><th className="number">On hand</th>{financial&&<th className="number">Stock value</th>}</tr></thead><tbody>{filtered.slice((page-1)*pageSize,page*pageSize).map(l=><tr key={l.id}><td data-label="Lot" className="cp-record-primary"><Link href={back+"?lot="+encodeURIComponent(l.id)}><strong>{l.number}</strong></Link></td><td data-label="Product">{l.product}</td><td data-label="Quality">{l.quality}</td><td data-label="Origin"><span className="lot-origin">{l.origin.replaceAll("_"," ")}</span></td><td data-label="Created">{new Date(l.createdAt).toLocaleDateString("en-GB",{timeZone:"Asia/Colombo"})}</td><td data-label="On hand" className="number">{qty(l.quantity)} {l.unit}</td>{financial&&<td data-label="Stock value" className="number">{money(l.value)}</td>}</tr>)}{!filtered.length&&<tr><td colSpan={financial?7:6} className="table-empty">No matching lots.</td></tr>}</tbody></table>
      {filtered.length>pageSize&&<nav className="lot-pagination" aria-label="Lot pages">{page>1&&<Link className="ghost" href={href(page-1)}>Previous</Link>}<span className="lot-count">Page {page} of {Math.ceil(filtered.length/pageSize)}</span>{page*pageSize<filtered.length&&<Link className="ghost" href={href(page+1)}>Next</Link>}</nav>}
    </section>
  </div>;
}
