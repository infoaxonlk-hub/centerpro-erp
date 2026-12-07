"use client";
import { businessModules, moduleKeys, normalizeModules, type BusinessModuleKey } from "@/lib/business-modules";
export function ModuleAccessChecklist({value,onChange,hiddenModules=[],onHiddenChange,disabled=false}:{value:BusinessModuleKey[];onChange:(value:BusinessModuleKey[])=>void;hiddenModules?:BusinessModuleKey[];onHiddenChange?:(value:BusinessModuleKey[])=>void;disabled?:boolean}) {
 function toggle(key:BusinessModuleKey,enabled:boolean) {
   if(enabled) onChange(normalizeModules([...value,key]));
   else {
     const removed = new Set<string>([key]);
     for(const item of businessModules) if("parent" in item && removed.has(item.parent)) removed.add(item.key);
     onChange(value.filter(k=>!removed.has(k)));
   }
 }
 return <section className="business-modules"><div className="business-section-heading"><div><h3>Module Access</h3><p>{value.length} of {moduleKeys.length} modules enabled</p></div>
   <div className="business-buttons"><button className="ghost" type="button" disabled={disabled} onClick={()=>onChange([...moduleKeys])}>Enable all</button>
   <button className="ghost" type="button" disabled={disabled} onClick={()=>onChange(["dashboard"])}>Disable optional modules</button></div></div>
   <div className="business-module-grid">{businessModules.map(module=><div key={module.key} style={{display:"grid",gap:4,minWidth:0}}><label>
     <input type="checkbox" checked={value.includes(module.key)} disabled={disabled||("required" in module && module.required)}
       onChange={event=>toggle(module.key,event.target.checked)}/>
     <span>{module.name}{"required" in module&&<small>Required core</small>}{"parent" in module&&<small>Requires {businessModules.find(m=>m.key===module.parent)?.name}</small>}</span>
   </label>{onHiddenChange&&!value.includes(module.key)&&!("required" in module&&module.required)&&<label style={{paddingInlineStart:16,fontSize:"0.85em"}}><input type="checkbox" checked={hiddenModules.includes(module.key)} disabled={disabled} onChange={event=>onHiddenChange(event.target.checked?[...hiddenModules,module.key]:hiddenModules.filter(key=>key!==module.key))}/><span>Hide Module<small>When unchecked, show as locked</small></span></label>}</div>)}</div></section>;
}
