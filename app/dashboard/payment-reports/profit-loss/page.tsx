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
   <div className="pnl-overview-grid">
    <article className="pnl-metric pnl-metric-revenue"><span className="pnl-metric-label">Sales revenue</span><strong>{money(data?.revenue)}</strong><small>Confirmed sales less approved returns</small></article>
    <article className="pnl-metric pnl-metric-gross"><span className="pnl-metric-label">Gross profit</span><strong>{money(data?.grossProfit)}</strong><small>Revenue less cost of goods sold</small></article>
    <article className="pnl-metric pnl-metric-net"><span className="pnl-metric-label">Net operating profit</span><strong>{money(data?.netProfit)}</strong><small>After operating expenses and adjustments</small></article>
   </div>
   <div className="pnl-statement-grid">
    <section className="pnl-statement-card">
     <div className="pnl-statement-title"><span className="pnl-statement-icon pnl-icon-income">↗</span><div><h3>Income &amp; direct costs</h3><p>How sales turn into gross profit</p></div></div>
     <div className="pnl-detail-row"><div><span>Sales revenue</span><small>Net confirmed sales</small></div><strong>{money(data?.revenue)}</strong></div>
     <div className="pnl-detail-row"><div><span>Cost of goods sold</span><small>Stock cost of items sold</small></div><strong>{money(data?.cogs)}</strong></div>
     <div className="pnl-detail-total pnl-total-gross"><span>Gross profit</span><strong>{money(data?.grossProfit)}</strong></div>
    </section>
    <section className="pnl-statement-card">
     <div className="pnl-statement-title"><span className="pnl-statement-icon pnl-icon-expense">−</span><div><h3>Expenses &amp; adjustments</h3><p>How operating costs are treated</p></div></div>
     <div className="pnl-detail-row pnl-expense-focus"><div><span>Recorded expenses</span><small>Total expenses entered for this period</small></div><strong>{money(data?.recordedExpenses)}</strong></div>
     <div className="pnl-detail-row"><div><span>Capitalized into production</span><small>Transferred to completed production cost</small></div><strong>{money(data?.capitalizedExpenses)}</strong></div>
     <div className="pnl-detail-total"><span>Operating expenses after capitalization</span><strong>{money(data?.operatingExpenses)}</strong></div>
     <div className="pnl-detail-row"><div><span>Scrap loss</span><small>Inventory value written off as scrap</small></div><strong>{money(data?.scrapLoss)}</strong></div>
     <div className="pnl-detail-row"><div><span>Purchase return cost variance</span><small>Gain or loss from purchase returns</small></div><strong>{money(data?.purchaseCostVariance)}</strong></div>
    </section>
   </div>
   <section className="pnl-final-card">
    <div><span className="pnl-final-kicker">BOTTOM LINE</span><h3>Net operating profit</h3><p>Gross profit less operating expenses, scrap loss and adjusted for purchase return variance</p></div>
    <strong>{money(data?.netProfit)}</strong>
   </section>
   <section className="pnl-inventory-card"><div><span className="pnl-inventory-symbol">▦</span><div><strong>Closing inventory valuation</strong><small>Value of stock remaining at the end of the selected period</small></div></div><strong>{money(data?.closingInventory)}</strong></section>
   <div className="pnl-report-notes"><p>Unsold production remains in inventory. Linked production expenses are reclassified once; supplier payments and cash movements are not additional expenses.</p><small>Management valuation subledger, not a statutory general ledger. Taxes, depreciation and other unrecorded accounting adjustments are outside this report.</small></div>
  </section>}
 </main>;
}
