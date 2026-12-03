"use client";
import type {ComponentPropsWithoutRef} from "react";
import {formatMoney} from "../lib/money";
import "./money-input.css";
type Props=ComponentPropsWithoutRef<"input">;
export function MoneyInput({value,...props}:Props){
 const shown=(typeof value==="number"||typeof value==="string")&&String(value)!==""&&Number.isFinite(Number(value));
 return <span className={"cp-money-input"+(shown?" cp-money-input-filled":"")}><input {...props} type="number" value={value} inputMode="decimal"/>{shown&&<span className="cp-money-input-display" aria-hidden="true">{formatMoney(value as number|string)}</span>}</span>;
}
