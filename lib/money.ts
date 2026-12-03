// Presentation only. Keep database and calculation values numeric.
const decimal = new Intl.NumberFormat("en-US", {useGrouping:true,minimumFractionDigits:2,maximumFractionDigits:2});
export function formatMoney(value:number|string):string {
 const n=Number(value);
 if (!Number.isFinite(n)) return "—";
 return (n<0?"-Rs. ":"Rs. ")+decimal.format(Math.abs(n));
}
export const moneyFormatter={format:formatMoney};

/** Keep partial decimal input intact; never round while the user is typing. */
export function normalizeMoneyEdit(text:string):string|null {
 const raw=text.replace(/,/g,"").replace(/^\s*Rs\.\s*/i,"").trim();
 if(!/^\d*(?:\.\d{0,2})?$/.test(raw)) return null;
 return raw;
}
export function groupMoneyEdit(raw:string):string {
 const [whole,fraction]=raw.split(".");
 return whole.replace(/\B(?=(\d{3})+(?!\d))/g,",")+(fraction===undefined?"":"."+fraction);
}
export function moneyEditCaret(grouped:string,rawOffset:number):number {
 if(rawOffset<=0)return 0;
 let seen=0;
 for(let i=0;i<grouped.length;i++){if(grouped[i]!==","&&++seen===rawOffset)return i+1;}
 return grouped.length;
}
export function moneyEditValue(value:unknown):string {
 if(value===undefined||value===null||value==="")return "";
 const n=Number(value);
 if(!Number.isFinite(n))return "";
 return n.toFixed(2);
}
