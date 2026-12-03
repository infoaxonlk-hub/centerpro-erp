// Presentation only. Do not use formatted strings as accounting inputs.
const decimal = new Intl.NumberFormat("en-US", {useGrouping:true,minimumFractionDigits:2,maximumFractionDigits:2});
export function formatMoney(value:number|string|bigint):string {
 const n=typeof value==="bigint"?value:Number(value);
 return typeof n==="number"&&!Number.isFinite(n)?"—":(n<0?"-Rs. ":"Rs. ")+decimal.format(typeof n==="bigint"?(n<BigInt(0)?-n:n):Math.abs(n));
}
export const moneyFormatter={format:formatMoney};
