"use client";
import {useState} from 'react';
import type {Center,Product} from './manufacturing-order-form';
const ALL='__all_categories__',NONE='__uncategorized__';
const categoryOf=(p:Product)=>p.category?.trim()||NONE;
export function BomProductFields({products,productId,qualityId,output,onChange,label='Product',suggestedCategory,categoryPreference,onCategoryPreference}:{products:Product[];productId:string;qualityId:string;output:boolean;onChange:(product:string,quality:string)=>void;label?:string;suggestedCategory?:string;categoryPreference?:string;onCategoryPreference?:(category:string)=>void}){
 const eligible=products.filter(p=>(output?p.can_be_manufactured!==false:p.can_be_purchased!==false||p.can_be_manufactured!==false)&&p.product_qualities.some(q=>q.is_active));
 const selected=products.find(p=>p.id===productId),qualities=selected?.product_qualities.filter(q=>q.is_active)??[];
 const categories=[...new Set(eligible.map(categoryOf))].sort((a,b)=>a.localeCompare(b));
 const [localCategory,setLocalCategory]=useState<string|null>(null);
 const [search,setSearch]=useState('');
 const preferred=localCategory??(selected?categoryOf(selected):categoryPreference??suggestedCategory??ALL);
 const category=categories.includes(preferred)?preferred:ALL;
 const term=search.trim().toLocaleLowerCase();
 const filtered=eligible.filter(p=>(category===ALL||categoryOf(p)===category)&&(!term||[p.code,p.name,p.category].some(v=>v?.toLocaleLowerCase().includes(term))));
 return <><div className="bom-product-picker"><label>{label} category<select aria-label={label+' category'} value={category} onChange={e=>{setLocalCategory(e.target.value);onCategoryPreference?.(e.target.value);setSearch('')}}><option value={ALL}>All eligible categories</option>{categories.map(c=><option key={c} value={c}>{c===NONE?'Uncategorized':c}</option>)}</select></label><label>Search {label.toLowerCase()}<input type="search" value={search} placeholder="Name or code" onChange={e=>setSearch(e.target.value)}/></label><label>{label}<select required value={productId} onChange={e=>{const p=eligible.find(p=>p.id===e.target.value);onChange(e.target.value,p?.product_qualities.find(q=>q.is_active)?.id??'')}}><option value="">Select product</option>{productId&&!filtered.some(p=>p.id===productId)&&<option value={productId}>{selected?selected.code+' · '+selected.name+' (selected)':'Unavailable product'}</option>}{filtered.map(p=><option key={p.id} value={p.id}>{p.code} · {p.name}</option>)}</select><small>{filtered.length} matching products{!filtered.length?' · Change category or search':''}</small></label></div><label>Quality<select required value={qualityId} onChange={e=>onChange(productId,e.target.value)}><option value="">Select quality</option>{qualityId&&!qualities.some(q=>q.id===qualityId)&&<option value={qualityId}>Unavailable quality</option>}{qualities.map(q=><option key={q.id} value={q.id}>{q.name}</option>)}</select><small>Unit: {selected?.unit_of_measure??'—'}</small></label></>;
}
export function BomDestinationFields({centers,centerId,locationId,onChange,label='Destination'}:{centers:Center[];centerId:string;locationId:string;onChange:(center:string,location:string)=>void;label?:string}){
 const locations=centers.find(c=>c.id===centerId)?.locations.filter(l=>l.is_active)??[];
 return <><label>{label} center<select required value={centerId} onChange={e=>{const c=centers.find(c=>c.id===e.target.value);onChange(e.target.value,c?.locations.find(l=>l.is_default)?.id??c?.locations[0]?.id??'')}}><option value="">Select center</option>{centerId&&!centers.some(c=>c.id===centerId)&&<option value={centerId}>Unavailable center</option>}{centers.map(c=><option key={c.id} value={c.id}>{c.code} · {c.name}</option>)}</select></label><label>{label} location<select required value={locationId} onChange={e=>onChange(centerId,e.target.value)}><option value="">Select location</option>{locationId&&!locations.some(l=>l.id===locationId)&&<option value={locationId}>Unavailable location</option>}{locations.map(l=><option key={l.id} value={l.id}>{l.code} · {l.name}</option>)}</select></label></>;
}
