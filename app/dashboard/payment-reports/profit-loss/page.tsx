import {requirePermission} from "@/lib/access";
import {readAll} from "@/lib/read-all";
import {Building2,CalendarDays,FileBarChart2} from "lucide-react";
import "./profit-loss.css";
const money=(value:unknown)=>new Intl.NumberFormat('en-LK',{style:'currency',currency:'LKR'}).format(Number(value??0));
export default async function ProfitLossPage({searchParams}:{searchParams:Promise<{from?:string;to?:string;center?:string}>}){
 const{profile,supabase}=await requirePermission('payment_reports');const params=await searchParams;
 const today=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Colombo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
 const from=params.from??today.slice(0,7)+'-01',to=params.to??today,center=params.center||null;
 const centers=await readAll<{id:string;code:string;name:string}>(supabase,'centers','id,code,name',profile.organization_id);
 const{data,error}=await supabase.rpc('profit_loss_report',{p_from:from,p_to:to,p_center:center});
 const rows=[['Sales revenue','revenue'],['Cost of goods sold','cogs'],['Gross profit','grossProfit'],['Recorded expenses','recordedExpenses'],['Less: expenses capitalized into production','capitalizedExpenses'],['Operating expenses after capitalization','operatingExpenses'],['Scrap loss','scrapLoss'],['Purchase return cost variance (gain / loss)','purchaseCostVariance'],['Net operating profit','netProfit'],['Closing inventory valuation','closingInventory']];
 return <main className="pnl-page">
  <header className="page-heading pnl-heading">
   <div>
    <span className="eyebrow dark">FINANCIAL REPORTS</span>
    <h1>Profit &amp; Loss</h1>
    <p>Accrual management report · Sri Lanka transaction dates · permitted centers</p>
   </div>
  </header>
  <form className="panel pnl-filter-card">
   <div className="pnl-filter-heading">
    <span className="pnl-filter-icon"><CalendarDays size={18}/></span>
    <div><h2>Report filters</h2><p>Choose the reporting period and center.</p></div>
   </div>
   <div className="pnl-filter-grid">
    <label className="pnl-field"><span>From date</span><input type="date" name="from" defaultValue={from} required/></label>
    <label className="pnl-field"><span>To date</span><input type="date" name="to" defaultValue={to} required/></label>
    <label className="pnl-field pnl-center-field"><span>Center</span><span className="pnl-select-wrap"><Building2 size={17}/><select name="center" defaultValue={center??''}><option value="">All permitted centers</option>{centers.map(c=><option key={c.id} value={c.id}>{c.code} · {c.name}</option>)}</select></span></label>
    <button className="primary pnl-submit" type="submit"><FileBarChart2 size={17}/> View report</button>
   </div>
  </form>
  {error?<section className="panel pnl-error-card"><p className="alert error" role="alert">{error.message}</p><p>This report requires Payment Reports, Sales, Inventory and Expenses module access.</p></section>:<section className="panel pnl-results-card">
   <div className="pnl-results-heading"><div><span className="eyebrow dark">REPORT SUMMARY</span><h2>Financial overview</h2><p>Values for the selected reporting period.</p></div><span className="pnl-period"><CalendarDays size={14}/>{from} – {to}</span></div>
   <div className="pnl-statement-wrap">
    <table className="pnl-statement-table">
     <thead><tr><th scope="col">Description</th><th scope="col">Calculation / details</th><th scope="col">Amount (LKR)</th></tr></thead>
     <tbody>
      <tr className="pnl-group-row"><th colSpan={3} scope="colgroup">INCOME</th></tr>
      <tr><td className="pnl-description">Sales revenue</td><td className="pnl-explanation">Confirmed sales less approved sales returns and cancellations</td><td className="pnl-value">{money(data?.revenue)}</td></tr>
      <tr className="pnl-group-row"><th colSpan={3} scope="colgroup">DIRECT COSTS</th></tr>
      <tr><td className="pnl-description">Cost of goods sold</td><td className="pnl-explanation">Stock cost of goods sold during the period</td><td className="pnl-value">{money(data?.cogs)}</td></tr>
      <tr className="pnl-subtotal-row"><td colSpan={2}>Gross profit <small>Sales revenue − Cost of goods sold</small></td><td className="pnl-value">{money(data?.grossProfit)}</td></tr>
      <tr className="pnl-group-row"><th colSpan={3} scope="colgroup">OPERATING EXPENSES</th></tr>
      <tr className="pnl-recorded-row"><td className="pnl-description">Recorded expenses</td><td className="pnl-explanation">Total expenses recorded for the selected period</td><td className="pnl-value">{money(data?.recordedExpenses)}</td></tr>
      <tr><td className="pnl-description">Less: Capitalized expenses</td><td className="pnl-explanation">Expenses transferred into completed production cost</td><td className="pnl-value">{money(data?.capitalizedExpenses)}</td></tr>
      <tr className="pnl-subtotal-row"><td colSpan={2}>Operating expenses <small>Recorded expenses − Capitalized expenses</small></td><td className="pnl-value">{money(data?.operatingExpenses)}</td></tr>
      <tr className="pnl-group-row"><th colSpan={3} scope="colgroup">OTHER ADJUSTMENTS</th></tr>
      <tr><td className="pnl-description">Scrap loss</td><td className="pnl-explanation">Inventory value written off as scrap</td><td className="pnl-value">{money(data?.scrapLoss)}</td></tr>
      <tr><td className="pnl-description">Purchase return cost variance</td><td className="pnl-explanation">Cost variance gain or loss from purchase returns</td><td className="pnl-value">{money(data?.purchaseCostVariance)}</td></tr>
      <tr className="pnl-net-row"><td colSpan={2}>NET OPERATING PROFIT <small>Gross profit − Operating expenses − Scrap loss ± Purchase return cost variance</small></td><td className="pnl-value">{money(data?.netProfit)}</td></tr>
      <tr className="pnl-group-row"><th colSpan={3} scope="colgroup">INVENTORY POSITION</th></tr>
      <tr className="pnl-inventory-row"><td className="pnl-description">Closing inventory valuation</td><td className="pnl-explanation">Value of stock remaining at the end of the selected period</td><td className="pnl-value">{money(data?.closingInventory)}</td></tr>
     </tbody>
    </table>
   </div>
   <div className="pnl-report-notes"><p>Unsold production remains in inventory. Linked production expenses are reclassified once; supplier payments and cash movements are not additional expenses.</p><small>Management valuation subledger, not a statutory general ledger. Taxes, depreciation and other unrecorded accounting adjustments are outside this report.</small></div>
  </section>}
 </main>;
}
