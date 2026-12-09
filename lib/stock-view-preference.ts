"use client";
import {createContext,createElement,useContext,useSyncExternalStore,type ReactNode} from "react";
export const stockViewOptions=[
 {value:"cards",label:"Product cards"},
 {value:"table",label:"Detailed table"},
 {value:"chart",label:"Stock graph"},
 {value:"fsn",label:"Movement (FSN)"},
] as const;
export type StockViewMode=typeof stockViewOptions[number]["value"];
const key="centerpro-stock-view",eventName="centerpro-stock-view-change";
const defaults={key,defaultValue:"cards" as StockViewMode,locked:false};
const StockPreferenceContext=createContext(defaults);
const memory=new Map<string,StockViewMode>();
function valid(value:string|null):value is StockViewMode{return stockViewOptions.some(option=>option.value===value);}
export function StockPreferenceProvider({children,storageKey=key,defaultValue="cards",locked=false}:{children:ReactNode;storageKey?:string;defaultValue?:StockViewMode;locked?:boolean}){
 return createElement(StockPreferenceContext.Provider,{value:{key:storageKey,defaultValue,locked}},children);
}
function subscribe(changed:()=>void){
 window.addEventListener("storage",changed);window.addEventListener(eventName,changed);
 return()=>{window.removeEventListener("storage",changed);window.removeEventListener(eventName,changed);};
}
function save(storageKey:string,value:StockViewMode){
 memory.set(storageKey,value);
 try{localStorage.setItem(storageKey,value);}catch{}
 window.dispatchEvent(new Event(eventName));
}
export function setStockViewPreference(value:StockViewMode){save(key,value);}
export function useStockViewPreference():readonly[StockViewMode,(value:StockViewMode)=>void,boolean]{
 const pref=useContext(StockPreferenceContext);
 const value=useSyncExternalStore(subscribe,()=>{if(pref.locked)return pref.defaultValue;try{const saved=localStorage.getItem(pref.key);return valid(saved)?saved:memory.get(pref.key)??pref.defaultValue;}catch{return memory.get(pref.key)??pref.defaultValue;}},()=>pref.defaultValue);
 return[value,v=>{if(!pref.locked)save(pref.key,v);},pref.locked] as const;
}
