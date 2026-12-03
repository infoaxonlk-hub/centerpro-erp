"use client";

import {moneyFormatter} from "@/lib/money";
import {useMemo,useState} from "react";
import {useRouter} from "next/navigation";
import {createClient} from "@/lib/supabase/client";
import {notify} from "@/components/feedback";

type Center={id:string;label:string;locations:{id:string;label:string}[]};
type Product={id:string;label:string;unit:string;tracksSacks?:boolean;qualities:{id:string;label:string}[]};
export function AdjustmentForm({centers,products,balances}:{centers:Center[];products:Product[];balances:{key:string;quantity:number;value:number;sacks?:number}[]}){
 const router=useRouter();const [center,setCenter]=useState(centers[0]?.id??"");const locations=centers.find(c=>c.id===center)?.locations??[];const [location,setLocation]=useState(locations[0]?.id??"");
 const [product,setProduct]=useState(products[0]?.id??"");const selected=products.find(p=>p.id===product);const [quality,setQuality]=useState(selected?.qualities[0]?.id??"");
 const [sacks,setSacks]=useState("");
 const [count,setCount]=useState("");const [cost,setCost]=useState("");const [reason,setReason]=useState("");const [busy,setBusy]=useState(false);const [request,setRequest]=useState("");
 const balance=useMemo(()=>balances.find(b=>b.key===[center,location,product,quality].join(":")),[balances,center,location,product,quality]);
 const current=balance?.quantity??0;const average=current>0?(balance?.value??0)/current:0;const counted=count===""?null:Number(count);const difference=counted===null?null:counted-current;
 async function submit(e:React.FormEvent){e.preventDefault();if(counted===null||!Number.isFinite(counted)||counted<0||Math.round(counted*1000)!==counted*1000)return notify("Enter a valid counted quantity (up to 3 decimals)","error");if(selected?.tracksSacks&&(sacks===""||!Number.isInteger(Number(sacks))||Number(sacks)<0))return notify("Enter a whole counted sack quantity","error");if(difference===0&&(!selected?.tracksSacks||Number(sacks)===(balance?.sacks??0)))return notify("The count matches system stock","error");if(current===0&&difference!==null&&difference>0&&(!Number.isFinite(Number(cost))||Number(cost)<0||cost===""))return notify("Enter the unit cost for new stock","error");if(reason.trim().length<3)return notify("Enter a reason for the adjustment","error");if(!window.confirm(`Adjust stock from ${current} to ${counted} ${selected?.unit??"units"}?`))return;
 const id=request||crypto.randomUUID();setRequest(id);setBusy(true);const {error}=await createClient().rpc("create_stock_adjustment",{p_request:id,p_center:center,p_location:location,p_product:product,p_quality:quality,p_counted:counted,p_unit_cost:current===0?Number(cost):null,p_reason:reason.trim(),p_counted_sacks:selected?.tracksSacks?Number(sacks):null});setBusy(false);if(error)return notify(error.message,"error");notify("Stock adjustment recorded");setRequest("");setCount("");setSacks("");setCost("");setReason("");router.refresh();}
 return <form className="panel stock-adjust-form" onSubmit={submit}><h2>Physical stock count</h2><p>Choose one product and quality at one location. The system records the difference from the current balance.</p><div className="stock-adjust-grid">
 <label>Center<select value={center} onChange={e=>{setCenter(e.target.value);setLocation(centers.find(c=>c.id===e.target.value)?.locations[0]?.id??"")}}>{centers.map(c=><option key={c.id} value={c.id}>{c.label}</option>)}</select></label>
 <label>Location<select value={location} onChange={e=>setLocation(e.target.value)}>{locations.map(l=><option key={l.id} value={l.id}>{l.label}</option>)}</select></label>
 <label>Product<select value={product} onChange={e=>{setProduct(e.target.value);setQuality(products.find(p=>p.id===e.target.value)?.qualities[0]?.id??"")}}>{products.map(p=><option key={p.id} value={p.id}>{p.label}</option>)}</select></label>
 <label>Quality<select value={quality} onChange={e=>setQuality(e.target.value)}>{selected?.qualities.map(q=><option key={q.id} value={q.id}>{q.label}</option>)}</select></label></div>
 <div className="stock-adjust-count"><span>System quantity <strong>{current.toLocaleString("en-LK",{maximumFractionDigits:3})} {selected?.unit}</strong></span><label>Physically counted<input type="number" step="0.001" min="0" required value={count} onChange={e=>setCount(e.target.value)}/></label><span>Difference <strong>{difference===null?"—":`${difference>0?"+":""}${difference.toLocaleString("en-LK",{maximumFractionDigits:3})} ${selected?.unit}`}</strong></span></div>
 {selected?.tracksSacks&&<label className="stock-adjust-field">Physically counted sacks (system: {balance?.sacks??0})<input aria-label="Physically counted sacks" type="number" min="0" step="1" required value={sacks} onChange={e=>setSacks(e.target.value)}/><small>Use this to record opening sacks for existing stock, or correct the sack count without changing weight.</small></label>}
 {current===0&&difference!==null&&difference>0&&<label className="stock-adjust-field">Unit cost (LKR) for newly found stock<input type="number" min="0" step="0.01" required value={cost} onChange={e=>setCost(e.target.value)}/></label>}{current>0&&<p>Average unit cost used: {moneyFormatter.format(average)}</p>}
 <label className="stock-adjust-field">Reason<textarea required minLength={3} maxLength={500} rows={3} value={reason} onChange={e=>setReason(e.target.value)} placeholder="Explain the physical count difference"/></label><button className="primary" disabled={busy||!center||!location||!product||!quality||difference===null||(difference===0&&(!selected?.tracksSacks||sacks===""||Number(sacks)===(balance?.sacks??0)))}>{busy?"Saving…":"Confirm adjustment"}</button></form>;
}
