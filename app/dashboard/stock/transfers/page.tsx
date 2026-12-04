import {moneyFormatter} from "@/lib/money";
import {readStockSacks} from "@/lib/stock-sacks";
import Link from "next/link";
import "@/app/report-date-ranges.css";
import {dateRange} from "@/lib/report-dates";
import {Boxes} from "lucide-react";
import {requirePermission} from "@/lib/access";
import {StockTransferForm,type TransferBalance,type TransferCenter,type TransferLotBalance} from "./transfer-form";
import "../stock-chart.css";
import "./lot-selection.css";

type Rel<T>=T|T[]|null;
const one=<T,>(value:Rel<T>)=>Array.isArray(value)?value[0]??null:value;
const money=moneyFormatter;

export default async function StockTransfersPage({searchParams}:{searchParams:Promise<{from?:string;to?:string;transfer?:string}>}){
 const {supabase:s,profile}=await requirePermission("stock");
 const params=await searchParams;
 const {from,to,start,end}=dateRange(params);
 const selectedTransfer=typeof params.transfer==="string"&&/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(params.transfer)?params.transfer:null;
 let historyQuery=s.from("stock_transfers").select("id,transfer_number,from_label,to_label,note,total_quantity,total_value,created_at,stock_transfer_lines(product_name,quality_name,unit,quantity,unit_cost,line_value)").order("created_at",{ascending:false});
 if(selectedTransfer)historyQuery=historyQuery.eq("id",selectedTransfer);else{if(start)historyQuery=historyQuery.gte("created_at",start);if(end)historyQuery=historyQuery.lt("created_at",end);}
 const [{data:centerRows,error:centerError},{data:transferRows,error:transferError}]=await Promise.all([
  s.from("centers").select("id,code,name,locations(id,code,name,is_active)").eq("is_active",true).order("name"),
  historyQuery.limit(100),
 ]);
 if(centerError)throw new Error("Centers could not be loaded: "+centerError.message);
 if(transferError)throw new Error("Transfer history could not be loaded: "+transferError.message);
 const lotHistory=new Map<string,{lotId:string|null;name:string;product:string;quantity:number;direction:string}[]>();
 const transferIds=(transferRows??[]).map(t=>t.id);
 if(transferIds.length){
  const names=new Map<string,string>();
  for(let offset=0;;offset+=500){
   const {data,error}=await s.rpc("inventory_lot_metadata").range(offset,offset+499);
   if(error)throw new Error("Lot names could not be loaded: "+error.message);
   for(const row of data??[])names.set(row.lot_id,row.lot_number);
   if((data??[]).length<500)break;
  }
  for(let start=0;start<transferIds.length;start+=50){
   for(let offset=0;;offset+=500){
    const {data,error}=await s.from("stock_lot_allocations").select("id,lot_id,quantity,stock_movements!inner(reference_id,reference_type,movement_type,organization_id,products(name))").eq("stock_movements.organization_id",profile.organization_id).eq("stock_movements.reference_type","stock_transfer").in("stock_movements.reference_id",transferIds.slice(start,start+50)).order("id").range(offset,offset+499);
    if(error)throw new Error("Transfer lot history could not be loaded: "+error.message);
    for(const a of data??[]){
     const m=one(a.stock_movements);if(!m)continue;
     const records=lotHistory.get(m.reference_id)??[];
     records.push({lotId:a.lot_id,name:a.lot_id?names.get(a.lot_id)??a.lot_id:"Unassigned / Legacy",product:one(m.products)?.name??"Product",quantity:Math.abs(Number(a.quantity)),direction:m.movement_type==="transfer_out"?"Sent":"Received"});
     lotHistory.set(m.reference_id,records);
    }
    if((data??[]).length<500)break;
   }
  }
 }
 const centers=(centerRows??[]).map(c=>({id:c.id,code:c.code,name:c.name,locations:(c.locations??[]).filter(l=>l.is_active).map(l=>({id:l.id,code:l.code,name:l.name}))})).filter(c=>c.locations.length>0) as TransferCenter[];
 const rows:Awaited<ReturnType<typeof loadMoves>>["data"] extends (infer R)[]|null?R[]:never=[];
 function loadMoves(){return s.from("stock_movements").select("id,center_id,location_id,product_id,quality_id,movement_type,quantity,unit_cost,inventory_value,centers(name,code),locations(name,code),products(name,code,unit_of_measure,tracks_sacks),product_qualities(name)").order("created_at").order("id")}
 for(let offset=0;;offset+=500){const {data,error}=await loadMoves().range(offset,offset+499);if(error)throw new Error("Stock balances could not be loaded: "+error.message);rows.push(...data);if(data.length<500)break}
 const grouped=new Map<string,TransferBalance>();
 for(const row of rows){
  const center=one(row.centers),location=one(row.locations),product=one(row.products),quality=one(row.product_qualities);
  const key=[row.center_id,row.location_id,row.product_id,row.quality_id].join(":");
  const balance=grouped.get(key)??{key,centerId:row.center_id,locationId:row.location_id,productId:row.product_id,qualityId:row.quality_id,centerLabel:`${center?.code??""} · ${center?.name??""}`,locationLabel:`${location?.code??""} · ${location?.name??""}`,productCode:product?.code??"",productName:product?.name??"",qualityName:quality?.name??"",unit:product?.unit_of_measure??"unit",quantity:0,value:0,tracksSacks:product?.tracks_sacks};
  const sign=["purchase_in","transfer_in","adjustment_in"].includes(row.movement_type)?1:-1;
  balance.quantity+=sign*Number(row.quantity);balance.value+=sign*Number(row.inventory_value);grouped.set(key,balance);
 }
 const lotBalances:TransferLotBalance[]=[];
 for(let offset=0;;offset+=500){
  const {data,error}=await s.rpc("stock_lot_valuations").range(offset,offset+499);
  if(error)throw new Error("Lot balances could not be loaded: "+error.message);
  for(const l of data??[])if(Number(l.available_quantity)>0)lotBalances.push({
    centerId:l.center_id,locationId:l.location_id,productId:l.product_id,qualityId:l.quality_id,
    lotId:l.lot_id,lotNumber:l.lot_number,quantity:Number(l.available_quantity),unitCost:Number(l.unit_cost),
  });
  if((data??[]).length<500)break;
 }
 const sacks=await readStockSacks(s,profile.organization_id);
 for(const [key,row] of grouped){row.sacks=sacks.get(key);}
 const balances=[...grouped.values()].filter(x=>x.quantity>0.0001).sort((a,b)=>a.productName.localeCompare(b.productName)||a.qualityName.localeCompare(b.qualityName));
 return <>
  <div className="page-heading"><div><span className="eyebrow dark">INVENTORY</span><h1>Internal stock transfers</h1><p>Move stock between accessible centers or between locations inside a center.</p></div><Link className="ghost" href="/dashboard/stock"><Boxes size={16}/> Stock explorer</Link></div>
  <StockTransferForm centers={centers} balances={balances} lotBalances={lotBalances}/>
  <form className="panel report-date-form" method="get"><label>From<input type="date" name="from" defaultValue={from}/></label><label>To<input type="date" name="to" defaultValue={to}/></label><button className="primary">Apply dates</button><Link className="ghost" href="/dashboard/stock/transfers">Clear</Link></form>
  <section className="panel table-panel stock-transfer-history cp-responsive-table"><div className="stock-transfer-history-heading"><div><span className="eyebrow dark">MOVEMENT HISTORY</span><h2>{selectedTransfer?"Selected transfer":"Recent transfers"}</h2>{selectedTransfer&&<Link className="ghost" href="/dashboard/stock/transfers">Show all transfers</Link>}</div><span>{transferRows?.length??0} shown</span></div>
   <table><thead><tr><th>Transfer</th><th>From</th><th>To</th><th>Items</th><th className="number">Quantity</th><th className="number">Stock value</th><th>Date</th></tr></thead><tbody>{(transferRows??[]).map(transfer=><tr key={transfer.id}><td data-label="Transfer" className="cp-record-primary"><strong>{transfer.transfer_number}</strong>{transfer.note&&<small>{transfer.note}</small>}</td><td data-label="From">{transfer.from_label}</td><td data-label="To">{transfer.to_label}</td><td data-label="Items">{transfer.stock_transfer_lines.map(line=>`${line.product_name} · ${line.quality_name}`).join(", ")}{(lotHistory.get(transfer.id)??[]).map((l,i)=><small className="transfer-history-lot" key={i}>{l.direction} · {l.product} · {l.lotId?<Link href={"/dashboard/stock/lots?lot="+l.lotId}>{l.name}</Link>:l.name} · {l.quantity.toLocaleString("en-LK",{maximumFractionDigits:3})}</small>)}</td><td data-label="Quantity" className="number">{Number(transfer.total_quantity).toLocaleString("en-LK",{maximumFractionDigits:3})}</td><td data-label="Stock value" className="number">{money.format(Number(transfer.total_value))}</td><td data-label="Date">{new Date(transfer.created_at).toLocaleString("en-LK",{timeZone:"Asia/Colombo"})}</td></tr>)}{!transferRows?.length&&<tr><td colSpan={7} className="table-empty">No stock transfers have been recorded.</td></tr>}</tbody></table>
  </section>
 </>;
}
