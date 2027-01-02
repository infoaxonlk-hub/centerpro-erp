# Internal Fund Transfers (079)

Bank Management → Fund Transfers moves already-recorded funds from Admin Main or an assigned active Center Cash account to an active company bank account, from bank to cash, or between company banks. Both Cash and Bank modules and admin finance access are required. Postings are immediately effective at the server's current timestamp (Sri Lanka date in UI); historical dates and overdraft are intentionally not supported.

The immutable transfer records identify both sides and the actor. The cash entry uses the existing Cash Activity Clearing account; the bank entries use a dedicated fund_transfer_control contra classification. Bank-to-bank has distinct source keys for each leg. No sales, purchases, expense or stock records are created. Payment Reports cash balances now use the authoritative cash-account journal. Original transfers are never edited/deleted; a reversal posts the opposite transfer and must have sufficient source balance and valid active account access.

Cash Funding and Bank Funding remain separate for new external funds and opening balances only. Cash Handover preserves the existing Admin Main Cash to center receipt-confirmation workflow. The Bank Withdrawal option is removed from Cash Funding; use Fund Transfers for internal bank withdrawals. Existing RPCs and historical transactions remain unchanged.

## Verification and rollout

- Run node tests/fund-transfers.cjs and existing migration/production backup, responsive UI and cheque regressions.
- Run tests/fund-transfers-rollback.sql on CenterPro staging only; fixtures are rolled back. Never execute QA SQL on production.
- Verify staging Vercel Preview with both modules enabled, deposit, withdrawal, bank-to-bank, balance refresh, history, reversal, admin center assignment and mobile layout.
- Use the established production release workflow, fresh verified backup and migration approval before deployment. Do not use routine production deployment for this schema-coupled release.
