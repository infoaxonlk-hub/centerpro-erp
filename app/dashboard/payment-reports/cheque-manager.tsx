"use client";
import Link from "next/link";
import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ArrowDownLeft, ArrowUpRight, CalendarClock, CheckCircle2, CircleDollarSign, ExternalLink, RotateCcw, Search, TriangleAlert } from "lucide-react";
import { moneyFormatter as money } from "@/lib/money";
import { createClient } from "@/lib/supabase/client";
import { chequeDirection, chequeTiming, dayDifference, filterCheques, outgoingStatuses, sourceLabels, statusLabels, type ChequeDirection, type ChequeFilters, type ChequeRow } from "@/lib/cheque-register";

const uniq = (values: string[]) => [...new Set(values)].sort();
const defaultFilters = (direction: ChequeDirection): ChequeFilters => ({
  direction, center: "all", bank: "all", status: "all", source: "all",
  timing: "all", from: "", to: "", query: "",
});
const timingLabels = { all: "Any cheque date", future: "Future dated", today: "Dated today", past: "Date passed" };
const amount = (rows: ChequeRow[]) => rows.reduce((sum, row) => sum + row.amount, 0);

export function ChequeManager({ initialRows, today, reminderDays, isAdmin, salesAccess, farmAccess, expensesAccess }:
  { initialRows: ChequeRow[]; today: string; reminderDays: number; isAdmin: boolean; salesAccess: boolean; farmAccess: boolean; expensesAccess: boolean }) {
  const router = useRouter(), [pending, start] = useTransition();
  const [filters, setFilters] = useState(() => defaultFilters(initialRows.some(row => row.source === "sale") || !initialRows.some(row => row.source !== "sale") ? "incoming" : "outgoing"));
  const [days, setDays] = useState(String(reminderDays)), [message, setMessage] = useState("");
  const setFilter = (key: keyof ChequeFilters, value: string) => setFilters(current => ({ ...current, [key]: value }));
  const directionRows = initialRows.filter(row => chequeDirection(row.source) === filters.direction);
  const filtered = useMemo(() => filterCheques(initialRows, filters, today), [initialRows, filters, today]);
  const reviewRows = filtered.filter(row => row.status === "unverified" || row.status === "voided_source");
  const pendingRows = filtered.filter(row => row.status === "pending");
  const dueSoon = pendingRows.filter(row => { const d = dayDifference(row.chequeDate, today); return d !== null && d >= 0 && d <= reminderDays; });
  const overdue = pendingRows.filter(row => { const d = dayDifference(row.chequeDate, today); return d !== null && d < 0; });
  const datePassedReview = reviewRows.filter(row => { const d = dayDifference(row.chequeDate, today); return d !== null && d < 0; });
  const sources = uniq(directionRows.map(row => row.source));
  const statuses = uniq(directionRows.map(row => row.status));
  const changeDirection = (direction: ChequeDirection) => setFilters(defaultFilters(direction));

  function updateCheque(row: ChequeRow, next: string) {
    // Existing purchase status-only action. Do not call it for a new source.
    if (row.source !== "purchase" || row.status === "voided_source" || next === row.status) return;
    const notes = window.prompt("Optional status note (does not post a bank entry)", row.notes);
    if (notes === null) return;
    start(async () => {
      setMessage("");
      const { error } = await createClient().rpc("update_cheque_status", { target_payment: row.id, target_status: next, target_notes: notes });
      setMessage(error ? error.message : "Cheque status updated successfully.");
      if (!error) router.refresh();
    });
  }
  function saveDays() {
    const value = Number(days);
    if (!Number.isInteger(value) || value < 0 || value > 90) { setMessage("Reminder days must be between 0 and 90."); return; }
    start(async () => {
      setMessage("");
      const { error } = await createClient().rpc("update_cheque_reminder_days", { target_days: value });
      setMessage(error ? error.message : "Reminder setting saved successfully.");
      if (!error) router.refresh();
    });
  }
  return <>
    <div className="page-heading">
      <div><h1>Cheque Management</h1><p>Incoming and outgoing cheques by bank, date and status.</p></div>
      {isAdmin && <div className="cheque-setting">
        <label>Remind before<input type="number" min="0" max="90" value={days} onChange={e => setDays(e.target.value)}/><span>days</span></label>
        <button className="primary" disabled={pending} onClick={saveDays}>Save</button>
      </div>}
    </div>
    {message && <div role="status" className={`alert ${message.includes("successfully") ? "success" : "error"}`}>{message}</div>}
    <div className="cheque-direction" role="group" aria-label="Cheque direction">
      <button type="button" aria-pressed={filters.direction === "incoming"} onClick={() => changeDirection("incoming")}>
        <ArrowDownLeft/> Incoming <span>{initialRows.filter(row => row.source === "sale").length}</span>
      </button>
      <button type="button" aria-pressed={filters.direction === "outgoing"} onClick={() => changeDirection("outgoing")}>
        <ArrowUpRight/> Outgoing <span>{initialRows.filter(row => row.source !== "sale").length}</span>
      </button>
    </div>
    {filters.direction === "incoming" && (!salesAccess || !farmAccess) && <p className="cheque-scope">Only cheque records from enabled sales and service modules that you can access are shown.</p>}
    {filters.direction === "outgoing" && !expensesAccess && <p className="cheque-scope">Expense cheques require access to the Expenses module.</p>}
    {reviewRows.length > 0 && <div className="cheque-review-note"><TriangleAlert/><span>Needs review: bank clearance has not been recorded in CenterPro. Check the bank statement before treating these cheques as cleared or overdue.</span></div>}
    <section className="report-cards">
      <Metric icon={<CircleDollarSign/>} name="Recorded cheque total" value={amount(filtered)}/>
      <Metric icon={<CalendarClock/>} name={filters.direction === "incoming" ? "Future dated · review" : "Due soon"} value={filters.direction === "incoming" ? reviewRows.filter(row => (dayDifference(row.chequeDate, today) ?? 0) > 0).length : dueSoon.length} count/>
      <Metric icon={<TriangleAlert/>} name={filters.direction === "incoming" ? "Date passed · review" : "Overdue"} value={filters.direction === "incoming" ? datePassedReview.length : overdue.length} count/>
      <Metric icon={<CheckCircle2/>} name={filters.direction === "incoming" ? "Needs review" : "Marked cleared"} value={filters.direction === "incoming" ? amount(reviewRows) : amount(filtered.filter(row => row.status === "cleared"))}/>
    </section>
    <section className="panel report-filters cheque-filters">
      <div className="report-search"><Search/><input aria-label="Search cheques" value={filters.query} onChange={e => setFilter("query", e.target.value)} placeholder="Search cheque, bill, party or account…"/></div>
      <div className="report-selects">
        {isAdmin && <Select name="Center" value={filters.center} set={value => setFilter("center", value)} options={uniq(directionRows.map(row => row.center))}/>}
        <Select name="Bank" value={filters.bank} set={value => setFilter("bank", value)} options={uniq(directionRows.map(row => row.bank))}/>
        {filters.direction === "outgoing" && <Select name="Source" value={filters.source} set={value => setFilter("source", value)} options={sources} labels={sourceLabels}/>}
        <Select name="Status" value={filters.status} set={value => setFilter("status", value)} options={statuses} labels={statusLabels}/>
        <Select name="Cheque date" value={filters.timing} set={value => setFilter("timing", value)} options={["future", "today", "past"]} labels={timingLabels}/>
        <label>From<input type="date" value={filters.from} onChange={e => setFilter("from", e.target.value)}/></label>
        <label>To<input type="date" value={filters.to} onChange={e => setFilter("to", e.target.value)}/></label>
        <button className="ghost" onClick={() => setFilters(defaultFilters(filters.direction))}><RotateCcw/>Reset</button>
      </div>
    </section>
    <section className="panel table-panel report-table cheque-table cp-responsive-table">
      <table><thead><tr>
        <th>Cheque date</th><th>Cheque no.</th><th>Bill / Party</th>{isAdmin && <th>Center</th>}
        <th>{filters.direction === "incoming" ? "Recorded bank account" : "Bank / Account"}</th><th className="number">Amount</th><th>Status</th>{isAdmin && <th>Action</th>}
      </tr></thead><tbody>
        {filtered.map(row => {
          const diff = dayDifference(row.chequeDate, today);
          const urgent = row.status === "pending" && diff !== null && diff <= reminderDays;
          return <tr key={row.source + ":" + row.id} className={urgent ? diff! < 0 ? "cheque-overdue" : "cheque-due" : ""}>
            <td data-label="Cheque date" className="cp-record-primary"><b>{row.chequeDate ? new Date(row.chequeDate + "T00:00:00").toLocaleDateString("en-LK") : "—"}</b>{chequeTiming(row, today) && <small>{chequeTiming(row, today)}</small>}</td>
            <td data-label="Cheque number"><b>{row.chequeNumber}</b>{row.notes && <small>{row.notes}</small>}</td>
            <td data-label="Bill / Party">
              <span className="cheque-bill">{row.document}{row.documentHref && <Link href={row.documentHref} className="cheque-bill-link" aria-label={"Open " + row.document} title={"Open " + row.document}><ExternalLink size={16}/></Link>}</span>
              <small>{row.party} · {sourceLabels[row.source]}</small>
            </td>
            {isAdmin && <td data-label="Center">{row.center}</td>}
            <td data-label="Bank / Account">{row.bank}<small>{row.account}</small></td>
            <td data-label="Amount" className="number"><b>{money.format(row.amount)}</b></td>
            <td data-label="Status"><span className={`cheque-status ${row.status}`}>{statusLabels[row.status] ?? row.status}</span></td>
            {isAdmin && <td data-label="Update status" className="cp-record-actions">
              {row.source === "purchase" && row.status !== "voided_source"
                ? <select aria-label={"Update status of " + row.chequeNumber} disabled={pending} value={row.status} onChange={e => updateCheque(row, e.target.value)}>
                    {outgoingStatuses.map(value => <option key={value} value={value}>{statusLabels[value]}</option>)}
                  </select>
                : <small>Read only</small>}
            </td>}
          </tr>;
        })}
        {!filtered.length && <tr><td colSpan={isAdmin ? 8 : 6} className="table-empty">No accessible cheques match the selected filters.</td></tr>}
      </tbody></table>
    </section>
  </>;
}

function Select({ name, value, set, options, labels = {} }: { name: string; value: string; set: (value: string) => void; options: string[]; labels?: Record<string, string> }) {
  return <label>{name}<select value={value} onChange={e => set(e.target.value)}><option value="all">{labels.all ?? "All"}</option>
    {options.map(option => <option key={option} value={option}>{labels[option] ?? option}</option>)}</select></label>;
}
function Metric({ icon, name, value, count = false }: { icon: React.ReactNode; name: string; value: number; count?: boolean }) {
  return <article>{icon}<span><small>{name}</small><b>{count ? value : money.format(value)}</b></span></article>;
}
