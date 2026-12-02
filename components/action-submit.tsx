"use client";
import { useFormStatus } from "react-dom";
import { LoaderCircle } from "lucide-react";
import type { ReactNode } from "react";
export function ActionSubmit({label,pendingLabel,className="primary",icon}:{label:string;pendingLabel:string;className?:string;icon?:ReactNode}) {
  const {pending}=useFormStatus();
  return <><button type="submit" className={className} disabled={pending} aria-busy={pending}>{pending&&<LoaderCircle className="action-spinner" size={18}/>} {!pending&&icon}{pending?pendingLabel:label}</button><span className="action-status" role="status" aria-live="polite">{pending?pendingLabel:""}</span></>;
}
