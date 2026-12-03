// Presentation only. Keep database and calculation values numeric.
const decimal = new Intl.NumberFormat("en-US", {useGrouping:true,minimumFractionDigits:2,maximumFractionDigits:2});
export function formatMoney(value:number|string):string {
 const n=Number(value);
 if (!Number.isFinite(n)) return "—";
 return (n<0?"-Rs. ":"Rs. ")+decimal.format(Math.abs(n));
}
export const moneyFormatter={format:formatMoney};
