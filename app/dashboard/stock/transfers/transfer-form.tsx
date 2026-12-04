"use client";

import {moneyFormatter} from "@/lib/money";
import {useMemo,useRef,useState} from "react";
import {useRouter} from "next/navigation";
import {ArrowLeftRight,MapPin,MoveRight,Search,Plus,Trash2,Package,Layers} from "lucide-react";
import {createClient} from "@/lib/supabase/client";
import {notify} from "@/components/feedback";

export type TransferLocation={id:string;code:string;name:string};
export type TransferCenter={id:string;code:string;name:string;locations:TransferLocation[]};
export type TransferBalance={key:string;centerId:string;locationId:string;productId:string;qualityId:string;centerLabel:string;locationLabel:string;productCode:string;productName:string;qualityName:string;unit:string;quantity:number;value:number;tracksSacks?:boolean;sacks?:number};
export type TransferLotBalance={centerId:string;locationId:string;productId:string;qualityId:string;lotId:string|null;lotNumber:string;quantity:number;unitCost:number};
type DraftLine={key:string;quantity:string;sacks:string;manual:boolean;lots:Record<string,string>};
const money=moneyFormatter;
const lotKey=(lot:TransferLotBalance)=>lot.lotId??"legacy";
const roundQuantity=(n:number)=>Math.round(n*1000)/1000;
const qty=(n:number)=>n.toLocaleString("en-LK",{maximumFractionDigits:3});
const validQty=(raw:string,max:number)=>{
 const n=Number(raw);return raw.trim()!==""&&Number.isFinite(n)&&n>0&&n<=max+1e-9&&Math.abs(n-roundQuantity(n))<1e-9;
};

export function StockTransferForm({centers,balances,lotBalances}:{centers:TransferCenter[];balances:TransferBalance[];lotBalances:TransferLotBalance[]}){
 const router=useRouter();
 const firstCenter=centers[0]?.id??"";
 const nextCenter=centers.find(c=>c.id!==firstCenter)?.id??firstCenter;
 const [fromCenter,setFromCenter]=useState(firstCenter);
 const [toCenter,setToCenter]=useState(nextCenter);
 const [fromLocation,setFromLocation]=useState(centers.find(c=>c.id===firstCenter)?.locations[0]?.id??"");
 const [toLocation,setToLocation]=useState(centers.find(c=>c.id===nextCenter)?.locations.find(l=>nextCenter!==firstCenter||l.id!==(centers.find(c=>c.id===firstCenter)?.locations[0]?.id))?.id??"");
 const [draft,setDraft]=useState<DraftLine[]>([]);
 const [search,setSearch]=useState("");
 const [note,setNote]=useState("");
 const [busy,setBusy]=useState(false);
 const pending=useRef<{id:string;payload:string}|null>(null);
 const submitting=useRef(false);
 const fromLocations=centers.find(c=>c.id===fromCenter)?.locations??[];
 const toLocations=centers.find(c=>c.id===toCenter)?.locations??[];
 const sourceStock=useMemo(()=>balances.filter(x=>x.centerId===fromCenter&&x.locationId===fromLocation&&x.quantity>0),[balances,fromCenter,fromLocation]);
 const stockByKey=useMemo(()=>new Map(sourceStock.map(x=>[x.key,x])),[sourceStock]);
 const lotsByKey=useMemo(()=>{
  const map=new Map<string,TransferLotBalance[]>();
  for(const lot of lotBalances){
   if(lot.centerId!==fromCenter||lot.locationId!==fromLocation||lot.quantity<=0)continue;
   const key=[lot.centerId,lot.locationId,lot.productId,lot.qualityId].join(":");
   const rows=map.get(key)??[];rows.push(lot);map.set(key,rows);
  }
  return map;
 },[lotBalances,fromCenter,fromLocation]);
 const availableItems=sourceStock.filter(item=>!draft.some(line=>line.key===item.key));
 const term=search.trim().toLowerCase();
 const matchingItems=availableItems.filter(x=>!term||[x.productCode,x.productName,x.qualityName].some(v=>v.toLowerCase().includes(term)));
 const sameLocation=fromCenter===toCenter&&fromLocation===toLocation;
 const routeReady=!!fromCenter&&!!fromLocation&&!!toCenter&&!!toLocation&&!sameLocation;

 function patchLine(key:string,patch:Partial<DraftLine>){
  setDraft(current=>current.map(line=>line.key===key?{...line,...patch}:line));
 }
 function addItem(key:string){
  if(!stockByKey.has(key))return;
  setDraft(current=>current.some(line=>line.key===key)?current:[...current,{key,quantity:"",sacks:"",manual:false,lots:{}}]);
  setSearch("");
 }
 function removeItem(key:string){setDraft(current=>current.filter(line=>line.key!==key));}
 function resetSource(){setDraft([]);setSearch("");}
 function addLot(line:DraftLine,key:string){
  if(!key||Object.prototype.hasOwnProperty.call(line.lots,key))return;
  patchLine(line.key,{lots:{...line.lots,[key]:""}});
 }
 function removeLot(line:DraftLine,key:string){
  const next={...line.lots};delete next[key];patchLine(line.key,{lots:next});
 }

 const prepared=draft.map(line=>{
  const item=stockByKey.get(line.key);
  if(!item)return {line,item,quantity:0,estimate:0,valid:false,allocations:[] as {lot_id:string|null;quantity:number}[]};
  const lots=lotsByKey.get(line.key)??[];
  const selected=Object.entries(line.lots).map(([key,raw])=>({lot:lots.find(l=>lotKey(l)===key),raw}));
  const allocations=selected.flatMap(({lot,raw})=>lot?[{lot_id:lot.lotId,quantity:Number(raw)}]:[]);
  const quantity=line.manual?roundQuantity(allocations.reduce((sum,l)=>sum+l.quantity,0)):Number(line.quantity);
  const quantityValid=line.manual?selected.length>0&&selected.every(({lot,raw})=>!!lot&&validQty(raw,lot.quantity))&&quantity<=item.quantity+1e-9:validQty(line.quantity,item.quantity);
  const sackValue=Number(line.sacks);
  const sacksValid=!item.tracksSacks||(line.sacks.trim()!==""&&Number.isSafeInteger(sackValue)&&sackValue>=0&&sackValue<=(item.sacks??0));
  const estimate=line.manual?selected.reduce((sum,{lot,raw})=>sum+(lot&&Number.isFinite(Number(raw))?Math.max(0,Number(raw))*lot.unitCost:0),0):Math.max(0,Number.isFinite(quantity)?quantity:0)*Math.max(0,item.quantity?item.value/item.quantity:0);
  return {line,item,quantity,estimate,valid:quantityValid&&sacksValid,allocations};
 });
 const valid=prepared.length>0&&prepared.every(x=>x.valid);
 const totalValue=prepared.reduce((sum,x)=>sum+x.estimate,0);
 const totalsByUnit=new Map<string,number>();
 for(const x of prepared)if(x.item&&Number.isFinite(x.quantity)&&x.quantity>0)totalsByUnit.set(x.item.unit,roundQuantity((totalsByUnit.get(x.item.unit)??0)+x.quantity));
 const totalText=[...totalsByUnit].map(([unit,n])=>qty(n)+" "+unit).join(" · ")||"0";

 async function submit(event:React.FormEvent<HTMLFormElement>){
  event.preventDefault();
  if(submitting.current)return;
  if(!routeReady)return notify("Choose different source and destination locations","error");
  if(!valid)return notify("Complete the quantity, lot and sack details for every selected item","error");
  const lines=prepared.flatMap(({line,item,quantity,allocations})=>item?[{
   product_id:item.productId,quality_id:item.qualityId,quantity,
   sack_count:item.tracksSacks?Number(line.sacks):0,
   ...(line.manual?{lot_allocations:allocations}:{}),
  }]:[]);
  const payload={p_from_center:fromCenter,p_from_location:fromLocation,p_to_center:toCenter,p_to_location:toLocation,p_lines:lines,p_note:note};
  const fingerprint=JSON.stringify(payload);
  if(pending.current&&pending.current.payload!==fingerprint)return notify("The previous transfer result is uncertain. Restore its original details and retry, or check transfer history before starting a new request.","error");
  const operationId=pending.current?.id??crypto.randomUUID();
  pending.current={id:operationId,payload:fingerprint};submitting.current=true;setBusy(true);
  try{
   const {error}=await createClient().rpc(lines.some(line=>"lot_allocations" in line)?"create_stock_transfer_with_lots":"create_stock_transfer",{p_request:operationId,...payload});
   if(error){
    // A definitive PostgreSQL rejection rolled back the transaction. A network
    // failure may have committed; retain the request ID for the same retry.
    if(error.code&&/^[0-9A-Z]{5}$/.test(error.code))pending.current=null;
    notify(error.message,"error");return;
   }
   pending.current=null;notify("Stock transfer completed");resetSource();setNote("");router.refresh();
  }catch{
   notify("Transfer result could not be confirmed. Retry the same transfer to avoid duplicate stock movements.","error");
  }finally{submitting.current=false;setBusy(false);}
 }

 return <div className="stock-transfer-layout">
  <form className="panel stock-transfer-form smart-transfer-form" onSubmit={submit}>
   <div className="stock-transfer-form-heading"><div><span className="eyebrow dark">NEW MOVEMENT</span><h2>Transfer stock</h2><p>Select a route, add products and confirm.</p></div><span className="stock-transfer-icon"><ArrowLeftRight size={21}/></span></div>
   {!centers.length?<div className="alert error">No centers are available for your account.</div>:<fieldset className="smart-transfer-fields" disabled={busy}>
    <div className="stock-transfer-route">
     <fieldset><legend><MapPin size={15}/> FROM</legend><label>Center<select value={fromCenter} onChange={event=>{const value=event.target.value;setFromCenter(value);setFromLocation(centers.find(c=>c.id===value)?.locations[0]?.id??"");resetSource()}}>{centers.map(center=><option key={center.id} value={center.id}>{center.code} · {center.name}</option>)}</select></label><label>Location<select value={fromLocation} onChange={event=>{setFromLocation(event.target.value);resetSource()}}>{fromLocations.map(location=><option key={location.id} value={location.id}>{location.code} · {location.name}</option>)}</select></label></fieldset>
     <span className="stock-transfer-arrow"><MoveRight size={22}/></span>
     <fieldset><legend><MapPin size={15}/> TO</legend><label>Center<select value={toCenter} onChange={event=>{const value=event.target.value;setToCenter(value);const target=centers.find(c=>c.id===value);setToLocation(target?.locations.find(location=>value!==fromCenter||location.id!==fromLocation)?.id??target?.locations[0]?.id??"")}}>{centers.map(center=><option key={center.id} value={center.id}>{center.code} · {center.name}</option>)}</select></label><label>Location<select value={toLocation} onChange={event=>setToLocation(event.target.value)}>{toLocations.map(location=><option key={location.id} value={location.id}>{location.code} · {location.name}</option>)}</select></label></fieldset>
    </div>
    {sameLocation&&<div className="alert error">Choose a different destination location.</div>}
    <section className="smart-transfer-products">
     <div className="stock-transfer-item-heading"><div><h3>Items to transfer</h3><p>Add only the products you want to move.</p></div><span className="smart-transfer-count">{draft.length} selected</span></div>
     <div className="smart-transfer-picker">
      {sourceStock.length>8&&<label><span>Find product</span><div className="smart-transfer-search"><Search size={16} aria-hidden="true"/><input aria-label="Find available product" value={search} onChange={event=>setSearch(event.target.value)} placeholder="Search name or code"/></div></label>}
      <label><span><Plus size={15} aria-hidden="true"/> Add product</span><select aria-label="Add product" value="" disabled={!matchingItems.length} onChange={event=>addItem(event.target.value)}><option value="">{!sourceStock.length?"No stock at this location":!availableItems.length?"All products added":!matchingItems.length?"No matching products":"Select a product..."}</option>{matchingItems.map(item=><option key={item.key} value={item.key}>{item.productName} · {item.qualityName} · {qty(item.quantity)} {item.unit}</option>)}</select></label>
     </div>
     {!draft.length&&<div className="smart-transfer-empty"><Package size={24} aria-hidden="true"/><span>No items selected</span><small>Choose a product above to start.</small></div>}
     <div className="smart-transfer-lines">{prepared.map(({line,item,quantity,estimate,valid:lineValid})=>{
      if(!item)return <div className="smart-transfer-line" key={line.key}>Product no longer available.<button type="button" className="ghost" onClick={()=>removeItem(line.key)}>Remove</button></div>;
      const lots=lotsByKey.get(line.key)??[];
      const hasLots=lots.some(l=>l.lotId!==null);
      const remainingLots=lots.filter(l=>!Object.prototype.hasOwnProperty.call(line.lots,lotKey(l)));
      return <article className="smart-transfer-line" key={line.key}>
       <header className="smart-transfer-line-head"><div><strong>{item.productName}</strong><small>{item.productCode} · {item.qualityName}</small></div><button type="button" className="ghost smart-transfer-remove" title="Remove product" aria-label={"Remove "+item.productName} onClick={()=>removeItem(line.key)}><Trash2 size={17}/></button></header>
       <div className="smart-transfer-stock"><span>Available <strong>{qty(item.quantity)} {item.unit}</strong></span>{item.tracksSacks&&<span>{item.sacks===undefined?"Opening sack count needed":qty(item.sacks)+" sacks available"}</span>}{hasLots&&<span><Layers size={14} aria-hidden="true"/> {lots.filter(l=>l.lotId!==null).length} lots</span>}</div>
       <div className="smart-transfer-line-fields">
        {hasLots&&<label><span>Lot allocation</span><select aria-label={"Lot allocation for "+item.productName} value={line.manual?"manual":"auto"} onChange={event=>patchLine(line.key,{manual:event.target.value==="manual"})}><option value="auto">Automatic FIFO</option><option value="manual">Select lots manually</option></select></label>}
        {!line.manual&&<label><span>Transfer quantity ({item.unit})</span><input aria-label={"Transfer quantity for "+item.productName} type="number" inputMode="decimal" min="0.001" max={item.quantity} step="0.001" value={line.quantity} onChange={event=>patchLine(line.key,{quantity:event.target.value})} placeholder="0" required/></label>}
        {item.tracksSacks&&<label><span>Sacks to transfer</span><input aria-label={"Transfer sacks for "+item.productName} type="number" inputMode="numeric" min="0" max={item.sacks??0} step="1" value={line.sacks} onChange={event=>patchLine(line.key,{sacks:event.target.value})} placeholder="0 for loose stock" required/></label>}
       </div>
       {line.manual&&<div className="smart-transfer-lots">
        <label><span><Plus size={14} aria-hidden="true"/> Add lot</span><select aria-label={"Add lot for "+item.productName} value="" disabled={!remainingLots.length} onChange={event=>addLot(line,event.target.value)}><option value="">{remainingLots.length?"Select a lot...":"All available lots added"}</option>{remainingLots.map(l=><option key={lotKey(l)} value={lotKey(l)}>{l.lotNumber} · {qty(l.quantity)} {item.unit}</option>)}</select></label>
        {Object.entries(line.lots).map(([key,raw])=>{
         const lot=lots.find(l=>lotKey(l)===key);
         return <div key={key} className="smart-transfer-lot-row"><div className="smart-transfer-lot-name"><strong>{lot?.lotNumber??"Unavailable lot"}</strong><small>{lot?qty(lot.quantity)+" "+item.unit+" available":"Refresh stock and remove this lot"}</small></div><label><span>Qty ({item.unit})</span><input aria-label={"Transfer quantity for lot "+(lot?.lotNumber??key)} type="number" inputMode="decimal" min="0.001" max={lot?.quantity??0} step="0.001" value={raw} onChange={event=>patchLine(line.key,{lots:{...line.lots,[key]:event.target.value}})} placeholder="0" required/></label><button className="ghost smart-transfer-remove" type="button" aria-label={"Remove lot "+(lot?.lotNumber??key)} title="Remove lot" onClick={()=>removeLot(line,key)}><Trash2 size={16}/></button></div>;
        })}
       </div>}
       <footer className="smart-transfer-line-total"><span>{lineValid?"Ready":"Complete item details"}</span><strong>{qty(Number.isFinite(quantity)?quantity:0)} {item.unit} · {money.format(estimate)}</strong></footer>
      </article>;
     })}</div>
    </section>
    <label className="stock-transfer-note">Note (optional)<input value={note} onChange={event=>setNote(event.target.value)} maxLength={300} placeholder="e.g. Replenishment"/></label>
    <div className="stock-transfer-submit"><div><span>{draft.length} items · Estimated transfer value</span><strong>{totalText} · {money.format(totalValue)}</strong></div><button className="primary" disabled={busy||!routeReady||!valid}>{busy?"Transferring…":"Confirm transfer"}</button></div>
   </fieldset>}
  </form>
 </div>;
}
