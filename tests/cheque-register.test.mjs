import { test } from "node:test";
import assert from "node:assert/strict";
import { chequeDirection, chequeTiming, colomboDate, dayDifference, filterCheques } from "../lib/cheque-register.ts";

const today = "2027-01-01";
const row = (id, source, chequeDate, status = "unverified", extra = {}) => ({
  id, source, chequeDate, status, enteredAt: "2026-12-01T00:00:00Z", chequeNumber: id,
  document: "BILL-" + id, party: "Example customer", center: "A", bank: "B", account: "Example account",
  amount: 100, notes: "", ...extra,
});
const filters = (extra = {}) => ({ direction: "incoming", center: "all", bank: "all", status: "all",
  source: "all", timing: "all", from: "", to: "", query: "", ...extra });
const rows = [
  row("1", "sale", "2026-12-31"), row("2", "sale", today), row("3", "sale", "2027-01-20"),
  row("4", "purchase", today, "pending"), row("5", "expense", today),
  row("6", "sale", "", "unverified"), row("7", "sale", "2026-12-01", "voided_source"),
];

test("Colombo day and date comparisons are independent of runtime timezone", () => {
  assert.equal(colomboDate(new Date("2026-12-31T18:30:00Z")), today);
  assert.equal(dayDifference("2026-12-31", today), -1);
  assert.equal(dayDifference("2027-01-02", today), 1);
  assert.equal(dayDifference("", today), null);
});

test("incoming and outgoing are disjoint; expenses are outgoing", () => {
  assert.equal(chequeDirection("expense"), "outgoing");
  assert.deepEqual(filterCheques(rows, filters(), today).map(r => r.id), ["7","1","2","3","6"]);
  assert.deepEqual(filterCheques(rows, filters({direction:"outgoing"}), today).map(r => r.id), ["5","4"]);
});

test("unknown historical clearing is never represented as overdue or cleared", () => {
  assert.equal(chequeTiming(rows[0], today), "Date passed · verify bank");
  assert.equal(chequeTiming(rows[2], today), "Dated in 19 day(s)");
  assert.equal(chequeTiming(row("8", "purchase", "2026-12-31", "pending"), today), "1 day(s) overdue");
  assert.equal(chequeTiming(row("9", "purchase", "2026-12-31", "deposited"), today), "Awaiting clearance");
  assert.equal(chequeTiming(row("9", "sale", "2026-12-31", "cleared"), today), "");
  assert.equal(chequeTiming(rows[6], today), "");
});

test("date and source filters exclude missing and inapplicable dates", () => {
  assert.deepEqual(filterCheques(rows, filters({timing:"past"}), today).map(r => r.id), ["1"]);
  assert.deepEqual(filterCheques(rows, filters({timing:"future"}), today).map(r => r.id), ["3"]);
  assert.deepEqual(filterCheques(rows, filters({timing:"today"}), today).map(r => r.id), ["2"]);
  assert.deepEqual(filterCheques(rows, filters({from:today,to:"2027-01-20"}), today).map(r => r.id), ["2","3"]);
  assert.deepEqual(filterCheques(rows, filters({direction:"outgoing", source:"expense"}), today).map(r => r.id), ["5"]);
  assert.deepEqual(filterCheques(rows, filters({query:" bill-3 "}), today).map(r => r.id), ["3"]);
});
