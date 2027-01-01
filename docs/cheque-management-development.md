# Cheque management — implementation checkpoints

## Checkpoint 1: register visibility (no migration)
- Show authorized incoming sales cheques and outgoing purchase/expense cheques in one register.
- Preserve tenant/center RLS; no service-role client. Check actual logged-in users and module permissions in preview.
- Existing sales/expense rows have no clearing-state history: mark **Needs review**, never infer that a cheque has cleared or is overdue solely from its date.
- Existing purchase status action is status-only and does not post bank entries. New sources remain read-only until the transactional lifecycle is delivered.
- Display the recorded bank account, not an invented drawer bank. The original sales bank account was selected at payment entry and may not be the eventual deposit account.
- Compare totals with source payment tables; review cancelled orders/returns and source access.
- No database migration, bank posting or receivable adjustment in this checkpoint.

## Checkpoint 2: transactional lifecycle (must precede release of full feature)
- An organization-owned cheque instrument/register and typed allocations link the physical cheque to sales payments (initial tender or credit settlement), purchase payments or expenses. One instrument can allocate across multiple invoices. Keep original sources immutable and enforce allocation sum equals cheque total.
- Separate drawer bank/branch and cheque number/date from actual destination bank account, deposit timestamp/reference and actual bank clearing timestamp/reference.
- Status flow: needs review (legacy) / in hand (incoming) or issued (outgoing) -> deposited/presented -> cleared or returned; controlled cancellation/reversal. Future-date/due labels are derived rather than automatic clearing state. Do not allow a new post-dated cheque to be presented before the date on the instrument.
- Record cheque tender against a sale or settle a credit invoice atomically; show invoice amount due and conditional uncleared amount separately. No cash/bank posting at receipt. Add cheque tender to receivable and payable settlement forms; preserve payment validation and farm-service workflows.
- On actual verified clearance, append one bank book transaction at the actual effective date: debit for incoming and credit for outgoing. Never create bank entries on mere deposit. Idempotent event keys, atomic transaction, same-tenant bank validation, authorized center and status-transition checks.
- If returned or cancelled, reverse the exact original allocation once and restore the appropriate receivable/payable balance. For prior bank clearance, post a compensating bank transaction, not a destructive edit. Reconcile sales invoice, sales order and customer receivables; also reconcile affected purchase and expense balances. Preserve historical tender and audit logs. Handle anonymous/walk-in sales explicitly (require a named debtor before recording a receivable).
- Integrate voids/returns with cheque allocations; block ambiguous overlapping reversals until a supported path exists. Guard concurrency with row locks and deterministic event idempotency. No modification of historical migration files.
- Add granular permissions, explicit grants, RLS, same-tenant constraints, and audit trail. Verify finance-only visibility without weakening sales or expense permissions.
- Legacy reconciliation requires authorized review against bank statements, including already-entered manual bank entries; do not backfill cleared balances or apply outstanding adjustment just because a payment exists or cheque date passed.
- Receipt/P&L: show cheque received/awaiting clearance independently of invoice balance. Sales revenue/COGS are not changed by payment-method or clearance events. Provide cleared versus uncleared balances and status-aware reminders.

## Acceptance tests before production
1. Incoming and outgoing source visibility, date filters, pagination, mobile and desktop; same user/role and center restrictions as existing source records.
2. Initial sale cheque and mixed cash/cheque/credit; partial and full credit settlement; multi-invoice allocation; duplicate request and simultaneous status transitions.
3. Post-dated cheque due date and deposit guard; deposit leaves available bank balance unchanged; clearing adds exactly once with correct reference/date; returned before and after clearing restores only applicable debt and posts at most one compensating entry.
4. Outgoing supplier and expense lifecycle, including partial settlements; existing cash/card/transfer unaffected.
5. Returns/cancellation before and after cheque receipt/clearance; prevent negative debt and duplicate reversals. Correct original bill links and historical receipt labels.
6. Cross-tenant and center access; unauthorized user cannot register, update, or reconcile restricted cheques. Test disabled modules.
7. Existing records and bank statement reconciliation; compare staging balances and ledger net effects, preview UAT, migration manifest and isolation tests. Production backup and restore verification before release.
