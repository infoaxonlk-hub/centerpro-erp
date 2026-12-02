"use client";
import { useFormStatus } from "react-dom";
import { LoaderCircle } from "lucide-react";
import type { ReactNode } from "react";
export function ActionSubmit({label,pendingLabel,className="primary",icon,ariaLabel,title}:{label:string;pendingLabel:string;className?:string;icon?:ReactNode;ariaLabel?:string;title?:string}) {
  const {pending}=useFormStatus();
  return <><button type="submit" className={className} disabled={pending} aria-busy={pending} aria-label={ariaLabel??label} title={title??label}>{pending&&<LoaderCircle className="action-spinner" size={18}/>} {!pending&&icon}<span className={icon?"action-submit-label":undefined}>{pending?pendingLabel:label}</span></button><span className="action-status" role="status" aria-live="polite">{pending?pendingLabel:""}</span></>;
}
