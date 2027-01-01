export type ChequeSource = "sale" | "purchase" | "expense";
export type ChequeDirection = "incoming" | "outgoing";
export type ChequeRow = {
  id: string;
  source: ChequeSource;
  enteredAt: string;
  chequeDate: string;
  chequeNumber: string;
  document: string;
  documentHref?: string;
  party: string;
  center: string;
  bank: string;
  account: string;
  amount: number;
  status: string;
  notes: string;
  accountId?: string;
  actionDay?: string;
  drawer?: string;
  legacy?: string;
  farm?: boolean;
};

export const outgoingStatuses = ["pending", "deposited", "cleared", "bounced", "cancelled"] as const;
export const statusLabels: Record<string, string> = {
  pending: "Pending", deposited: "Deposited", cleared: "Cleared",
  bounced: "Returned", cancelled: "Cancelled", unverified: "Needs review",
  voided_source: "Cancelled bill · review",
};
export const sourceLabels: Record<ChequeSource, string> = {
  sale: "Sale", purchase: "Purchase", expense: "Expense",
};

export function chequeDirection(source: ChequeSource): ChequeDirection {
  return source === "sale" ? "incoming" : "outgoing";
}

export function colomboDate(date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Colombo", year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(date);
  const part = (type: string) => parts.find(p => p.type === type)?.value ?? "";
  return [part("year"), part("month"), part("day")].join("-");
}

export function dayDifference(date: string, today: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{4}-\d{2}-\d{2}$/.test(today)) return null;
  const diff = (Date.parse(date + "T00:00:00Z") - Date.parse(today + "T00:00:00Z")) / 86400000;
  return Number.isFinite(diff) ? diff : null;
}

export function chequeTiming(row: ChequeRow, today: string): string {
  const diff = dayDifference(row.chequeDate, today);
  if (diff === null || ["cleared", "cancelled", "bounced", "voided_source"].includes(row.status)) return "";
  if (row.status === "deposited") return "Awaiting clearance";
  if (row.status === "unverified") {
    if (diff < 0) return "Date passed · verify bank";
    if (diff === 0) return "Dated today · verify status";
    return "Dated in " + diff + " day(s)";
  }
  if (diff < 0) return Math.abs(diff) + " day(s) overdue";
  if (diff === 0) return "Due today";
  return "Due in " + diff + " day(s)";
}

export type ChequeFilters = {
  direction: ChequeDirection;
  center: string;
  bank: string;
  status: string;
  source: string;
  timing: string;
  from: string;
  to: string;
  query: string;
};

export function filterCheques(rows: ChequeRow[], filters: ChequeFilters, today: string): ChequeRow[] {
  const query = filters.query.trim().toLowerCase();
  return rows.filter(row => {
    const diff = dayDifference(row.chequeDate, today);
    const active = row.status === "pending" || row.status === "unverified";
    return chequeDirection(row.source) === filters.direction
      && (filters.center === "all" || row.center === filters.center)
      && (filters.bank === "all" || row.bank === filters.bank)
      && (filters.status === "all" || row.status === filters.status)
      && (filters.source === "all" || row.source === filters.source)
      && (filters.timing === "all" ||
        (active && diff !== null && ((filters.timing === "future" && diff > 0)
          || (filters.timing === "today" && diff === 0)
          || (filters.timing === "past" && diff < 0))))
      && (!filters.from || (row.chequeDate && row.chequeDate >= filters.from))
      && (!filters.to || (row.chequeDate && row.chequeDate <= filters.to))
      && (!query || [row.chequeNumber, row.document, row.party, row.bank, row.account].join(" ").toLowerCase().includes(query));
  }).sort((a, b) => (a.chequeDate || "9999-12-31").localeCompare(b.chequeDate || "9999-12-31")
    || a.source.localeCompare(b.source) || a.id.localeCompare(b.id));
}
