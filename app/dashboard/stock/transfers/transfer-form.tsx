"use client";

import {moneyFormatter} from "@/lib/money";
import {useMemo,useState} from "react";
import {useRouter} from "next/navigation";
import {ArrowLeftRight,MapPin,MoveRight,Search} from "lucide-react";
import {createClient} from "@/lib/supabase/client";
import {notify} from "@/components/feedback";

export type TransferLocation={id:string;code:string;name:string};
export type TransferCenter={id:string;code:string;name:string;locations:TransferLocation[]};
export type TransferBalance={key:string;centerId:string;locationId:string;productId:string;qualityId:string;centerLabel:string;locationLabel:string;productCode:string;productName:string;qualityName:string;unit:string;quantity:number;value:number;tracksSacks?:boolean;sacks?:number};
export type TransferLotBalance={centerId:string;locationId:string;productId:string;qualityId:string;lotId:string|null;lotNumber:string;quantity:number;unitCost:number};
const money=moneyFormatter;
const lotKey=(lot:TransferLotBalance)=>lot.lotId??"legacy";
const roundQuantity=(n:number)=>Math.round(n*1000)/1000;

export function StockTransferForm({centers,balances,lotBalances}:{centers:TransferCenter[];balances:TransferBalance[];lotBalances:TransferLotBalance[]}){
 const router=useRouter();
 const firstCenter=centers[0]?.id??"";
 const nextCenter=centers.find(c=>c.id!==firstCenter)?.id??firstCenter;
 const [fromCenter,setFromCenter]=useState(firstCenter);
 const [toCenter,setToCenter]=useState(nextCenter);
 const [fromLocation,setFromLocation]=useState(centers.find(c=>c.id===firstCenter)?.locations[0]?.id??"");
 const [toLocation,setToLocation]=useState(centers.find(c=>c.id===nextCenter)?.locations.find(l=>nextCenter!==firstCenter||l.id!==(centers.find(c=>c.id===firstCenter)?.locations[0]?.id))?.id??"");
 const [sackCounts,setSackCounts]=useState<Record<string,string>>({});
 const [quantities,setQuantities]=useState<Record<string,string>>({});
 const [manualModes,setManualModes]=useState<Record<string,boolean>>({});
 const [lotQuantities,setLotQuantities]=useState<Record<string,Record<string,string>>>({});
 const [search,setSearch]=useState("");
 const [note,setNote]=useState("");
 const [busy,setBusy]=useState(false);
 const [requestId,setRequestId]=useState("");
 const fromLocations=centers.find(c=>c.id===fromCenter)?.locations??[];
 const toLocations=centers.find(c=>c.id===toCenter)?.locations??[];
 const sourceStock=useMemo(()=>balances.filter(x=>x.centerId===fromCenter&&x.locationId===fromLocation),[balances,fromCenter,fromLocation]);
 const visibleStock=useMemo(()=>{const term=search.trim().toLowerCase();return sourceStock.filter(x=>!term||`${x.productCode} ${x.productName} ${x.qualityName}`.toLowerCase().includes(term))},[sourceStock,search]);
 const lotsFor=(item:TransferBalance)=>lotBalances.filter(l=>l.centerId===item.centerId&&l.locationId===item.locationId&&l.productId===item.productId&&l.qualityId===item.qualityId);
 const manualAllocations=(item:TransferBalance)=>lotsFor(item).map(l=>({lot_id:l.lotId,quantity:Number(lotQuantities[item.key]?.[lotKey(l)]??0)})).filter(l=>l.quantity>0);
 const itemQuantity=(item:TransferBalance)=>manualModes[item.key]?roundQuantity(manualAllocations(item).reduce((sum,l)=>sum+l.quantity,0)):Number(quantities[item.key]??0);
 const invalidManual=sourceStock.some(item=>manualModes[item.key]&&lotsFor(item).some(l=>{
  const n=Number(lotQuantities[item.key]?.[lotKey(l)]??0);
  return !Number.isFinite(n)||n<0||n>l.quantity||Math.abs(n-roundQuantity(n))>1e-9;
 }));
 const lines=sourceStock.map(item=>({
  product_id:item.productId,quality_id:item.qualityId,quantity:itemQuantity(item),
  sack_count:item.tracksSacks?(sackCounts[item.key]===""||sackCounts[item.key]===undefined?null:Number(sackCounts[item.key])):0,
  ...(manualModes[item.key]?{lot_allocations:manualAllocations(item)}:{}),
 })).filter(line=>line.quantity>0);
 const totalQuantity=lines.reduce((sum,line)=>sum+line.quantity,0);
 const totalValue=sourceStock.reduce((sum,item)=>sum+(manualModes[item.key]
  ?lotsFor(item).reduce((v,l)=>v+Math.max(0,Number(lotQuantities[item.key]?.[lotKey(l)]??0)||0)*l.unitCost,0)
  :Math.max(0,itemQuantity(item))*Math.max(0,item.quantity?item.value/item.quantity:0)),0);
 const resetSourceSelection=()=>{setQuantities({});setSackCounts({});setManualModes({});setLotQuantities({});};
 const sameLocation=fromCenter===toCenter&&fromLocation===toLocation;

 async function submit(event:React.FormEvent<HTMLFormElement>){
  event.preventDefault();
  if(sameLocation)return notify("Choose a different destination location","error");
  if(invalidManual)return notify("Check selected lot quantities","error");
  if(!lines.length)return notify("Enter a quantity for at least one item","error");
  const operationId=requestId||crypto.randomUUID();
  setRequestId(operationId);setBusy(true);
  const {error}=await createClient().rpc(lines.some(line=>"lot_allocations" in line)?"create_stock_transfer_with_lots":"create_stock_transfer",{p_request:operationId,p_from_center:fromCenter,p_from_location:fromLocation,p_to_center:toCenter,p_to_location:toLocation,p_lines:lines,p_note:note});
  setBusy(false);
  if(error)return notify(error.message,"error");
  notify("Stock transfer completed");
  setRequestId("");resetSourceSelection();setSearch("");setNote("");
  router.refresh();
 }

 return <div className="stock-transfer-layout">
  <form className="panel stock-transfer-form" onSubmit={submit}>
   <div className="stock-transfer-form-heading"><div><span className="eyebrow dark">NEW MOVEMENT</span><h2>Transfer stock</h2><p>Choose automatic FIFO or specify the actual lots to move. The original lot identity and allocated inventory value follow the stock.</p></div><span className="stock-transfer-icon"><ArrowLeftRight size={21}/></span></div>
   {!centers.length?<div className="alert error">No centers are available for your account.</div>:<>
    <div className="stock-transfer-route">
     <fieldset><legend><MapPin size={15}/> FROM</legend><label>Center<select value={fromCenter} onChange={event=>{const value=event.target.value;setFromCenter(value);setFromLocation(centers.find(c=>c.id===value)?.locations[0]?.id??"");resetSourceSelection()}}>{centers.map(center=><option key={center.id} value={center.id}>{center.code} · {center.name}</option>)}</select></label><label>Location<select value={fromLocation} onChange={event=>{setFromLocation(event.target.value);resetSourceSelection()}}>{fromLocations.map(location=><option key={location.id} value={location.id}>{location.code} · {location.name}</option>)}</select></label></fieldset>
     <span className="stock-transfer-arrow"><MoveRight size={22}/></span>
     <fieldset><legend><MapPin size={15}/> TO</legend><label>Center<select value={toCenter} onChange={event=>{const value=event.target.value;setToCenter(value);const target=centers.find(c=>c.id===value);setToLocation(target?.locations.find(location=>value!==fromCenter||location.id!==fromLocation)?.id??target?.locations[0]?.id??"")}}>{centers.map(center=><option key={center.id} value={center.id}>{center.code} · {center.name}</option>)}</select></label><label>Location<select value={toLocation} onChange={event=>setToLocation(event.target.value)}>{toLocations.map(location=><option key={location.id} value={location.id}>{location.code} · {location.name}</option>)}</select></label></fieldset>
    </div>
    {sameLocation&&<div className="alert error">Choose a different destination location. A transfer cannot move stock to the same location.</div>}
    <div className="stock-transfer-item-heading"><div><h3>Items to transfer</h3><p>Only items with available stock at the source are listed.</p></div><div className="stock-transfer-search"><Search size={16}/><input value={search} onChange={event=>setSearch(event.target.value)} placeholder="Find product or quality"/></div></div>
    <div className="stock-transfer-items">{visibleStock.map(item=>{
      const lots=lotsFor(item),manual=!!manualModes[item.key];
      return <div key={item.key} className="stock-transfer-item-group">
        <div className="stock-transfer-item">
          <span className="stock-transfer-product"><strong>{item.productCode} · {item.productName}</strong><small>{item.qualityName} · Average cost {money.format(item.quantity>0?item.value/item.quantity:0)} / {item.unit}</small></span>
          <span className="stock-transfer-available">Available <strong>{item.quantity.toLocaleString("en-LK",{maximumFractionDigits:3})} {item.unit}</strong>{item.tracksSacks&&<small>{item.sacks===undefined?"Opening sack count needed":item.sacks+" sacks"}</small>}</span>
          <label className="stock-transfer-quantity"><small>Transfer quantity</small>{manual?<strong>{itemQuantity(item).toLocaleString("en-LK",{maximumFractionDigits:3})} {item.unit}</strong>:<input aria-label={"Transfer quantity for "+item.productName} type="number" min="0" max={item.quantity} step="0.001" value={quantities[item.key]??""} onChange={event=>setQuantities(current=>({...current,[item.key]:event.target.value}))} placeholder="0"/>}</label>
          {item.tracksSacks&&<label className="stock-transfer-quantity stock-transfer-sacks"><small>Sacks to transfer (0 for loose)</small><input aria-label={"Transfer sacks for "+item.productName} type="number" min="0" max={item.sacks??0} step="1" required={itemQuantity(item)>0} value={sackCounts[item.key]??""} onChange={event=>setSackCounts(current=>({...current,[item.key]:event.target.value}))}/></label>}
        </div>
        {lots.some(l=>l.lotId!==null)&&<div className="stock-transfer-lot-panel">
          <label>Lot allocation<select aria-label={"Lot allocation for "+item.productName} value={manual?"manual":"auto"} onChange={event=>setManualModes(current=>({...current,[item.key]:event.target.value==="manual"}))}><option value="auto">Automatic FIFO</option><option value="manual">Select lots manually</option></select></label>
          {manual&&<div className="stock-transfer-lot-list">{lots.map(l=><label className="stock-transfer-lot-row" key={lotKey(l)}><span><strong>{l.lotNumber}</strong><small>Available {l.quantity.toLocaleString("en-LK",{maximumFractionDigits:3})} {item.unit} · {money.format(l.unitCost)} / {item.unit}</small></span><input aria-label={"Transfer quantity for lot "+l.lotNumber} type="number" min="0" max={l.quantity} step="0.001" placeholder="0" value={lotQuantities[item.key]?.[lotKey(l)]??""} onChange={event=>setLotQuantities(current=>({...current,[item.key]:{...current[item.key],[lotKey(l)]:event.target.value}}))}/></label>)}</div>}
        </div>}
      </div>;
    })}{!visibleStock.length&&<p className="table-empty">{sourceStock.length?"No items match the search.":"No available stock at this source location."}</p>}</div>
    {invalidManual&&<p className="alert error">Selected lot quantities must be within available stock and use at most three decimals.</p>}
    <label className="stock-transfer-note">Note (optional)<input value={note} onChange={event=>setNote(event.target.value)} maxLength={300} placeholder="e.g. Replenishment for another center"/></label>
    <div className="stock-transfer-submit"><div><span>{lines.length} item type(s) · Total quantity / estimated value</span><strong>{totalQuantity.toLocaleString("en-LK",{maximumFractionDigits:3})} · {money.format(totalValue)}</strong></div><button className="primary" disabled={busy||sameLocation||!lines.length||invalidManual}>{busy?"Transferring…":"Confirm transfer"}</button></div>
   </>}
  </form>
 </div>;
}
