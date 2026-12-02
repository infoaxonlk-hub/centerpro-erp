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
   <div className="pnl-table-wrap">
    <table className="pnl-table">
     <thead><tr><th scope="col">Section</th><th scope="col">Financial item</th><th scope="col" className="pnl-amount-heading">Amount (LKR)</th></tr></thead>
     <tbody>{rows.map(([label,key])=>{
      const section=key==="revenue"?"Revenue":key==="cogs"?"Direct costs":key==="grossProfit"?"Profit":key==="recordedExpenses"||key==="capitalizedExpenses"||key==="operatingExpenses"?"Expenses":key==="scrapLoss"||key==="purchaseCostVariance"?"Adjustments":key==="netProfit"?"Final result":"Inventory";
      const note=key==="recordedExpenses"?"Total expenses recorded during this period":key==="capitalizedExpenses"?"Expenses transferred into completed production":key==="operatingExpenses"?"Recorded expenses less capitalized expenses":key==="grossProfit"?"Revenue less cost of goods sold":key==="netProfit"?"Profit after operating expenses and adjustments":key==="closingInventory"?"Value of stock remaining at period end":"";
      const rowClass=key==="grossProfit"?"pnl-table-subtotal":key==="recordedExpenses"?"pnl-table-recorded":key==="netProfit"?"pnl-table-net":key==="closingInventory"?"pnl-table-inventory":"";
      return <tr key={key} className={rowClass}><td><span className={`pnl-section-tag pnl-section-${section.toLowerCase().replaceAll(" ","-")}`}>{section}</span></td><td><span className="pnl-table-label">{label}</span>{note&&<small className="pnl-table-note">{note}</small>}</td><td className="pnl-table-amount">{money(data?.[key])}</td></tr>;
     })}</tbody>
    </table>
   </div>
   <div className="pnl-report-notes"><p>Unsold production remains in inventory. Linked production expenses are reclassified once; supplier payments and cash movements are not additional expenses.</p><small>Management valuation subledger, not a statutory general ledger. Taxes, depreciation and other unrecorded accounting adjustments are outside this report.</small></div>
  </section>}
 </main>;
}
