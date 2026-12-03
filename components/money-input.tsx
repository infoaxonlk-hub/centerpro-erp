"use client";
import {useLayoutEffect,useRef,useState,type ComponentPropsWithoutRef} from "react";
import {formatMoney,groupMoneyEdit,normalizeMoneyEdit,moneyEditCaret,moneyEditValue} from "../lib/money";
import "./money-input.css";
type Props=Omit<ComponentPropsWithoutRef<"input">,"onChange"> & {onValueChange:(raw:string)=>void};
export function MoneyInput({value,onValueChange,type: _type,inputMode: _mode,min,max,step,onFocus,onBlur,onKeyDown,required,...props}:Props){
 const inputRef=useRef<HTMLInputElement>(null);
 const cursor=useRef<number|null>(null);
 const [focused,setFocused]=useState(false);
 const [draft,setDraft]=useState(()=>moneyEditValue(value));
 const external=moneyEditValue(value);
 const raw=focused&&(Number(draft)===Number(external)||draft==="."&&Number(external)===0)?draft:external;
 const display=focused?groupMoneyEdit(raw):external?formatMoney(external):"";
 const numeric=Number(raw);
 const invalid=raw!==""&&raw!=="."&&(!Number.isFinite(numeric)||(min!==undefined&&numeric<Number(min))||(max!==undefined&&numeric>Number(max))||(step!==undefined&&step!=="any"&&Number(step)>0&&Math.abs((numeric-Number(min??0))/Number(step)-Math.round((numeric-Number(min??0))/Number(step)))>0.001));
 useLayoutEffect(()=>{
  const el=inputRef.current;
  if(!el)return;
  el.setCustomValidity(invalid?"Enter an amount within the allowed range and precision.":raw==="."?"Enter a valid amount.":"");
  if(cursor.current!==null){const pos=cursor.current;cursor.current=null;el.setSelectionRange(pos,pos);}
 });
 function accept(text:string,offset:number){
  const next=normalizeMoneyEdit(text);
  if(next===null)return;
  const prefix=normalizeMoneyEdit(text.slice(0,offset));
  const grouped=groupMoneyEdit(next);
  cursor.current=moneyEditCaret(grouped,prefix?.length??next.length);
  setDraft(next);
  onValueChange(next==="."?"":next);
  // React may bail out if a separator was edited without changing the numeric value.
  if(next===raw&&inputRef.current){inputRef.current.value=grouped;inputRef.current.setSelectionRange(cursor.current,cursor.current);cursor.current=null;}
 }
 return <input {...props} ref={inputRef} type="text" inputMode="decimal" required={required} value={display} className={["cp-money-input",props.className].filter(Boolean).join(" ")}
  onFocus={e=>{setDraft(external);setFocused(true);onFocus?.(e);}}
  onBlur={e=>{setFocused(false);onBlur?.(e);}}
  onChange={e=>accept(e.currentTarget.value,e.currentTarget.selectionStart??e.currentTarget.value.length)}
  onKeyDown={e=>{
   onKeyDown?.(e);if(e.defaultPrevented)return;
   const el=e.currentTarget,start=el.selectionStart??0,end=el.selectionEnd??start;
   if(start!==end)return;
   if(e.key==="Backspace"&&start>1&&el.value[start-1]===","){e.preventDefault();accept(el.value.slice(0,start-2)+el.value.slice(start),start-2);}
   if(e.key==="Delete"&&el.value[start]===","&&start+1<el.value.length){e.preventDefault();accept(el.value.slice(0,start)+el.value.slice(start+2),start);}
  }}/>;
}
