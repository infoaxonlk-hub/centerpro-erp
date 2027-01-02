"use client";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeftRight, Undo2 } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { moneyFormatter } from "@/lib/money";
import { notify } from "@/components/feedback";

export type TransferAccount={id:string;type:"cash"|"bank";name:string;active:boolean;balance:number};
export type TransferRow={id:string;from_type:string;from_cash_id:string|null;from_bank_id:string|null;to_type:string;to_cash_id:string|null;to_bank_id:string|null;amount:number;reference:string;description:string;created_at:string;reversal_of:string|null};
const money=(v:number)=>moneyFormatter.format(v);
const kinds={deposit:["cash","bank"],withdrawal:["bank","cash"],bank:["bank","bank"]} as const;
type Kind=keyof typeof kinds;

export function TransferWorkspace({accounts,rows,reversedIds}:{accounts:TransferAccount[];rows:TransferRow[];reversedIds:string[]}){
 const router=useRouter();
 const [kind,setKind]=useState<Kind>("deposit");
 const [from,setFrom]=useState("");const [to,setTo]=useState("");
 const [amount,setAmount]=useState("");const [reference,setReference]=useState("");const [description,setDescription]=useState("");
 const [busy,setBusy]=useState(false);const [error,setError]=useState("");
 const [reversal,setReversal]=useState<TransferRow|null>(null);const [reason,setReason]=useState("");
 const pending=useRef<{key:string;id:string}|null>(null);
 const fromOptions=accounts.filter(a=>a.active&&a.type===kinds[kind][0]);
 const toOptions=accounts.filter(a=>a.active&&a.type===kinds[kind][1]&&a.id!==from);
 const source=fromOptions.find(a=>a.id===from);const destination=toOptions.find(a=>a.id===to);
 const value=Number(amount);
 const valid=!!source&&!!destination&&/^\d+(\.\d{1,2})?$/.test(amount)&&value>0&&value<=source.balance&&value<1e12&&!!reference.trim()&&!!description.trim();
 const name=(id:string|null)=>accounts.find(a=>a.id===id)?.name??"Unavailable account";
 async function submit(){
   if(!valid||busy)return;
   const payload={p_from_type:source!.type,p_from:from,p_to_type:destination!.type,p_to:to,p_amount:value,p_reference:reference.trim(),p_description:description.trim()};
   await run("create_fund_transfer",payload,()=>{setAmount("");setReference("");setDescription("");});
 }
 async function run(fn:string,payload:Record<string,string|number>,done:()=>void){
   if(busy)return;
   const key=JSON.stringify([fn,payload]);
   if(pending.current&&pending.current.key!==key){
     setError("A previous request has an uncertain result. Retry the same request or refresh and check history before changing details.");return;
   }
   pending.current??={key,id:crypto.randomUUID()};
   setBusy(true);setError("");
   try{
     const {error:failure}=await createClient().rpc(fn,{...payload,p_request:pending.current.id});
     if(failure){
       // Explicit SQL/PostgREST error is a rejected transaction; transport errors retain the request.
       if(failure.code)pending.current=null;
       throw new Error(failure.message);
     }
     pending.current=null;done();notify("Fund transfer recorded");router.refresh();
   }catch(e){setError(e instanceof Error?e.message:"Could not confirm transfer. Retry with the same details.");}
   finally{setBusy(false);}
 }
 return <section className="bank-management transfer-workspace">
  <header className="page-heading"><div><h1>Fund Transfers</h1><p>Move existing business funds between cash and bank accounts.</p></div></header>
  <form className="panel transfer-form" onSubmit={e=>{e.preventDefault();void submit()}}>
   <h2><ArrowLeftRight size={20}/> New transfer</h2>
   <div className="transfer-fields">
    <label>Transfer type<select value={kind} onChange={e=>{setKind(e.target.value as Kind);setFrom("");setTo("");}} disabled={busy}>
      <option value="deposit">Cash deposit (Cash → Bank)</option><option value="withdrawal">Cash withdrawal (Bank → Cash)</option><option value="bank">Bank to bank</option>
    </select></label>
    <label>From account<select required value={from} onChange={e=>{setFrom(e.target.value);if(e.target.value===to)setTo("");}} disabled={busy}><option value="">Select source</option>{fromOptions.map(a=><option value={a.id} key={a.id}>{a.name}</option>)}</select>{source&&<small>Available: {money(source.balance)}</small>}</label>
    <label>To account<select required value={to} onChange={e=>setTo(e.target.value)} disabled={busy}><option value="">Select destination</option>{toOptions.map(a=><option value={a.id} key={a.id}>{a.name}</option>)}</select>{destination&&<small>Balance: {money(destination.balance)}</small>}</label>
    <label>Amount (LKR)<input type="number" min="0.01" step="0.01" required value={amount} onChange={e=>setAmount(e.target.value)} disabled={busy}/></label>
    <label>Deposit slip / reference<input required maxLength={120} value={reference} onChange={e=>setReference(e.target.value)} disabled={busy}/></label>
    <label>Description<input required maxLength={500} value={description} onChange={e=>setDescription(e.target.value)} disabled={busy}/></label>
   </div>
   {source&&destination&&value>0&&<div className="transfer-preview"><div><small>{source.name} after transfer</small><strong>{money(source.balance-value)}</strong></div><div><small>{destination.name} after transfer</small><strong>{money(destination.balance+value)}</strong></div></div>}
   {source&&value>source.balance&&<p className="alert error">Insufficient source balance.</p>}
   {error&&<p className="alert error" role="alert">{error}</p>}
   <p className="bank-note">Transfers post at the current date and time. This does not record income or an expense.</p>
   <button className="primary" disabled={!valid||busy}>{busy?"Saving…":"Record transfer"}</button>
  </form>
  <section className="panel transfer-history">
   <h2>Recent transfers</h2>
   {!rows.length?<p>No fund transfers recorded.</p>:<div className="transfer-list">{rows.map(t=>{
     const reversed=reversedIds.includes(t.id);
     return <article className="transfer-row" key={t.id}>
       <div><strong>{name(t.from_cash_id??t.from_bank_id)} → {name(t.to_cash_id??t.to_bank_id)}</strong><small>{new Date(t.created_at).toLocaleString("en-LK",{timeZone:"Asia/Colombo"})} · {t.reference}</small><span>{t.description}</span><small>{t.reversal_of?"Reversal":reversed?"Reversed":"Posted"}</small></div>
       <strong>{money(Number(t.amount))}</strong>
       {!t.reversal_of&&!reversed&&<button type="button" className="soft" onClick={()=>{setReversal(t);setReason("");setError("");}} disabled={busy}><Undo2 size={16}/> Reverse</button>}
     </article>;
   })}</div>}
  </section>
  {reversal&&<div className="dialog-backdrop"><form className="dialog bank-dialog" onSubmit={e=>{e.preventDefault();void run("reverse_fund_transfer",{p_transfer:reversal.id,p_reason:reason.trim()},()=>{setReversal(null);setReason("");});}}>
    <h2>Reverse transfer</h2><p>{money(Number(reversal.amount))} · {reversal.reference}</p><p>A new opposite transfer will be posted. The original record will remain.</p>
    <label>Reason<input required maxLength={500} value={reason} onChange={e=>setReason(e.target.value)} disabled={busy}/></label>
    {error&&<p className="alert error" role="alert">{error}</p>}
    <div className="dialog-actions"><button type="button" className="ghost" disabled={busy} onClick={()=>setReversal(null)}>Cancel</button><button className="primary" disabled={busy||!reason.trim()}>{busy?"Saving…":"Confirm reversal"}</button></div>
  </form></div>}
 </section>;
}
