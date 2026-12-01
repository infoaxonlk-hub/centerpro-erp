# CenterPro ERP — Project Decisions, Current State & Future Plan

**Repository:** `infoaxonlk-hub/centerpro-erp`  
**Project:** CenterPro ERP (Next.js / TypeScript / Supabase)  
**Consolidated snapshot:** 2026-12-01, Asia/Colombo  
**Purpose:** One project-wide handoff record for decisions, verified Git/release state, active work, known risks, and next steps. Read this before starting a new development session.

> **How to read this document:** Items are marked as **Decision**, **Verified**, **Pending**, or **Historical**. A requested feature is not treated as implemented just because it was discussed. GitHub state was checked on 2026-12-01; branch state can change after this snapshot. Re-check the live repository before executing commands or releases.

---

# 1. Project-wide operating decisions

## 1.1 Branch and release workflow — Decision

The intended development path is:

```text
feature/<feature-name>
        |
        |  feature complete, reviewed and tested
        v
   development
        |
        |  integration/regression and release review
        v
      main
        |
        v
    Production
```

Rules:

- Develop each feature or isolated fix in its own branch.
- Normally target feature PRs to `development`, not directly to `main`.
- Do not deploy unfinished feature branches to Production.
- Promote reviewed and tested changes from `development` to `main` through the normal release process.
- Do not merge, rebase, force-push, or deploy just to make branches look aligned. Inspect commit history and migration history first.
- Do not mix unrelated work into an active feature branch.
- Check `git status` before switching branches, pulling, rebasing, or resetting. Preserve uncommitted work.
- Use fast-forward-only pulls when the local branch is simply behind and has no diverging local commits.

**Important exception already in history:** Drying FIFO PR #20 was merged directly into `main` and deployed to Production. This was not the intended long-term workflow. Do not repeat that shortcut.

## 1.2 Water Treatment branch isolation — Decision

All unfinished Water Treatment implementation work stays on:

```text
feature/water-treatment-phase1
```

Do not merge it into `development` until the Water Treatment scope is complete and tested. Do not merge it directly into `main`. Keep unrelated features out of this branch.

PR #22 remains Draft/Open while development continues. Do not merge or close it without an explicit release decision.

## 1.3 Database and production safety — Decision

- Treat Production data and stock balances as live business data.
- Never run exploratory writes, test stock movements, or sample-order completion against Production.
- Use Development/Staging or rollback-only tests for validation.
- Inspect the migration plan, applied migration history, manifest, and checksum results before any database release.
- Back up and verify recovery/restore procedures before high-risk Production changes.
- Never rewrite an already-applied migration. Add a new forward migration for a correction.
- Do not claim that a migration or deployment is complete until the target environment has been checked.

## 1.4 Multi-tenant access — Decision

CenterPro is a shared-database, multi-tenant ERP. Organization boundaries must be enforced in server-side access checks and database RLS/write guards.

- Business records must be scoped by `organization_id`.
- Center-sensitive operations must respect the user's permitted centers.
- Do not trust organization or center IDs submitted by a browser when the server can derive them from the authenticated profile or parent record.
- A module entitlement, permission, organization boundary, and center access are separate gates; preserve all applicable checks.
- New modules must not expose data or navigation when the business has not enabled the module.

---

# 2. Live GitHub snapshot

Repository: [infoaxonlk-hub/centerpro-erp](https://github.com/infoaxonlk-hub/centerpro-erp)  
Default branch: `main`

## 2.1 Branch relationships checked on 2026-12-01

| Comparison | Result | Meaning |
|---|---:|---|
| `main` → `development` | `development` is 13 commits behind `main` | Branch history must be reconciled deliberately before a future release |
| `development` → `feature/water-treatment-phase1` | Feature is 2 commits ahead, 0 behind | Water Treatment has its own work on the Development baseline |
| `development` → `fix/drying-fifo-auto-consumption-development` | Fix branch is 4 commits ahead, 0 behind | Draft PR #21 contains the proposed Development integration |

At the time of the comparison:
- `development` head/base reference: `0d100f05fb1c85f0c6ca776e2228492a10469095`
- `main` head: `8d4fe142510fa2931af790ff5d023173e44e748e`
- Common base reported by GitHub: `0d100f05fb1c85f0c6ca776e2228492a10469095`

**Release warning:** `main` being 13 commits ahead of `development` is significant. Do not assume that a future `development` → `main` PR is a simple fast-forward or that the branches contain identical migration histories. Review the complete diff and reconcile the history in a controlled PR. No forced reset of either branch.

## 2.2 Open and historical pull requests

| PR | Target / Source | State at last check | Decision / notes |
|---|---|---|---|
| [#22 Water Treatment Phase 1 rebase](https://github.com/infoaxonlk-hub/centerpro-erp/pull/22) | `development` ← `feature/water-treatment-phase1` | Open, Draft, not merged | Keep Draft until Water Treatment is complete |
| [#21 Drying FIFO Development port](https://github.com/infoaxonlk-hub/centerpro-erp/pull/21) | `development` ← `fix/drying-fifo-auto-consumption-development` | Open, Draft, not merged | Review carefully; Production already received the corresponding fix through PR #20 |
| [#20 Drying FIFO Production release](https://github.com/infoaxonlk-hub/centerpro-erp/pull/20) | `main` ← `fix/drying-fifo-auto-consumption-main` | Closed, merged | Historical direct-to-main exception; merge commit `8d4fe142510fa2931af790ff5d023173e44e748e` |
| [#19 Original Drying FIFO draft](https://github.com/infoaxonlk-hub/centerpro-erp/pull/19) | `development` ← `fix/drying-fifo-auto-consumption` | Closed, not merged | Superseded; retain the branch until its unique work is confirmed unnecessary |

### PR #21 caution

PR #21's purpose is to carry the Drying FIFO change through the intended Development integration path. Its description states that Production migration 068 has already been applied and verified. It must not cause a duplicate Production migration or another Production deployment by itself. Review file and migration overlap against the current `development` and `main` histories before merging.

---

# 3. Migration history and release rules

## 3.1 Known Production migration history

The Production migration history previously verified included these entries:

- `065_milling_fifo_auto_consumption`
- `066_drying_process_support`
- `067_shared_bank_catalog`
- `068_drying_fifo_auto_consumption`

Recorded Production migration timestamps at the time of inspection:

- `20261120172456` — legacy schema reviewed baseline
- `20261120172613` — Milling FIFO auto consumption 065
- `20261127131325` — Drying process support 066
- `20261130085214` — Shared bank catalog 067
- `20261201154613` — Drying FIFO auto consumption 068

These are a dated snapshot, not a substitute for querying the live migration history before a future release.

## 3.2 Migration manifest and checksum rules — Decision

- Keep migration SQL files and the release manifest in sync.
- Preserve the repository's canonical `sha256-utf8-lf` / LF-normalized checksum convention.
- The Development verifier is designed to read the applied migration history and report pending files, missing local files, and checksum mismatches.
- Treat an applied migration checksum mismatch as a stop condition. Investigate why the file changed; do not casually modify the historical SQL or bypass the check.
- A migration that is pending in Development is not automatically safe to apply to Production. Check Production history independently.
- Renumbering is only acceptable before a migration has been applied in an environment and after checking every relevant manifest/history. Never rename an already-applied migration to make numbering look tidy.

## 3.3 Development database scripts

Scripts and commands discussed in the project:

- `npm run db:plan:dev` — review the planned Development database changes.
- `npm run db:setup:dev` — apply the configured Development setup.
- `npm run dev` — local application startup may run the configured predev database check.
- `CENTERPRO_AUTO_SETUP_DEV_DB=true` — opt-in setting used by the Development setup workflow.
- `scripts/dev-db-setup.mjs` — Development migration setup/verification entry point.
- `scripts/dev-db-verify.mjs` and `scripts/migration-checksum.mjs` — verification/checksum logic.

When a predev check reports an applied migration changed, stop and inspect the file, stored checksum, line endings, and branch history. Do not delete migration history or force-apply SQL as a shortcut.

---

# 4. Drying and Milling FIFO — decisions and current state

## 4.1 Milling FIFO behavior — Decision / implementation history

For milling raw-material BoM inputs:

- Use automatic source selection where the workflow is configured for FIFO.
- The input may use `source_selection='auto'` and `lot_id=NULL`.
- The allocator may consume across multiple available lots.
- Preserve Legacy-first source ordering and the established within-lot average valuation logic.
- The FIFO allocation preview should explain which lots and quantities are expected to be consumed.
- Actual stock movement is tied to order completion, not merely saving a Draft order.

Relevant implementation history included the milling FIFO feature branch and migration `065_milling_fifo_auto_consumption.sql`.

## 4.2 Drying FIFO behavior — Production fix verified in prior work

The Drying workflow was updated so raw-material auto inputs can use FIFO allocation, while Packing continues to require its explicit source/lot selection behavior.

Known Production state from the earlier verification:

- Production migration 068 was applied and verified.
- The Production application commit was `8d4fe142510fa2931af790ff5d023173e44e748e`.
- Production deployment for that commit was reported READY.
- The production completion guard was updated so the source-selection requirement applies to Packing, not automatically to Drying.

Example orders inspected:
- `MO-0000020` — Draft Drying order, 10,000 KG, automatic source selection.
- `MO-0000021` — Completed Drying order, 100 KG, explicit lot.
- `MO-0000022` — Draft Drying order, 100 KG, automatic FIFO.

**Operational rule:** A Draft order does not deduct stock. Check the estimated FIFO allocation first. Actual stock deduction/lot allocation is performed during order completion. Complete a real Production order only when the estimated lots and quantities are correct and the business user has approved the operation.

## 4.3 Staging validation recorded for PR #20

PR #20 description recorded:

- Drying FIFO integration test on Staging was rollback-only.
- A 50 kg Drying input allocated from the oldest available purchase lot at LKR 5,250, then rolled back cleanly.
- No temporary test orders remained and the lot quantity was unchanged at 70 kg.
- Existing Milling auto-allocation test used 150 kg across two lots with LKR 15,250 total lot value.
- Release migration plan, established migration history check, migration release test, and Vercel check passed before PR #20 was merged.

Do not interpret a rollback-only test as a real Production stock movement.

## 4.4 Rice mill BoM and manufacturing requirements

Requirements discussed for rice mill workflows include:

- Raw paddy as an input.
- Drying process and drying loss/weight reduction.
- Packing as a separate process.
- Different bag categories and packaging materials.
- Finished goods and by-products.
- Component-level source location selection where materials may be issued from different stores/locations.
- Labor cost per kilogram.
- Yield/loss percentage captured in costing and production calculations.

Example discussed: 100 kg raw paddy with 12% drying loss. This is an example assumption, not a universal fixed loss rate. Actual loss must be configurable/recorded for the relevant process or BoM.

---

# 5. Water Treatment module — decisions and delivery plan

## 5.1 Branch and release decision

- All unfinished Water Treatment work remains on `feature/water-treatment-phase1`.
- PR #22 targets `development` but stays Draft until module completion.
- No Production/Staging migration release is authorized merely because the branch or Preview builds successfully.
- Do not add unrelated project work to this feature branch.

## 5.2 Current foundation already present

The rebased feature branch includes:

- Water Treatment module registration under Inventory.
- Entitlement disabled by default.
- Navigation hidden while entitlement is disabled.
- Water Treatment permission/access integration.
- Plant registry, plant create/edit, plant details, and plant history foundations.
- Append-only plant history types for installation, service, repair, maintenance, and inspection.
- Organization/center/customer checks and RLS policy work.
- Asia/Colombo date-handling utility.
- Migration and test support.

Baseline feature commit before the planning-note commit:
`195a0ae5f16762527ec89d91da9e8381e08a0e9a`

The branch now also contains the Water Treatment-specific handoff note:
[WATER_TREATMENT_FUTURE_PLAN.md](https://github.com/infoaxonlk-hub/centerpro-erp/blob/feature/water-treatment-phase1/WATER_TREATMENT_FUTURE_PLAN.md)

## 5.3 Water Treatment migration numbers

On the feature branch:

- `070_water_treatment_module.sql`
- `071_water_treatment_plants.sql`
- `072_water_treatment_rls_access_fix.sql`

The module migrations were moved to 070–072 after the branch was rebased because Development already contained migrations 066 (Drying process support) and 067 (Shared Bank catalog). This preserves the current Development numbering and avoids reusing those prefixes.

Do not apply these Water Treatment migrations to Staging or Production until the feature is complete, the target migration history has been reviewed, and release approval is obtained.

## 5.4 Required workflows still to complete

### Quotation
- A4 layout with company letterhead.
- Quotation number series stored in the database.
- Item, quantity, and price handled separately.
- Quotation remains editable before confirmation.
- Confirmed quotation can become a Sales Order.
- PDF preview, export, and print support.

### Sales Orders
Support these types:
- New plant
- Service
- Domestic

Verify customer, plant, quotation, pricing, and status relationships.

### Job Cards and payments
- Job Cards linked to the relevant Sales Order.
- Required Job Card workflow and status transitions.
- A job requiring advance payment cannot start until the required advance payment is validated.
- Cheque clearing must be considered; an uncleared cheque must not be treated as cleared funds.
- Maintain traceability between the quotation, Sales Order, Job Card, customer, plant, and payment.

### Materials issue and returns
- Issue stock against a Job Card.
- Deduct issued quantities from the correct stock location.
- Record unused-material returns and restore stock correctly.
- Keep stock movement audit history.
- Validate available quantities, permissions, centers, and duplicate actions.

### Reports
- Report services performed within a selected date period.
- Respect tenant and permitted-center restrictions.
- Verify date filtering and Asia/Colombo boundaries.
- Provide print/export support where required.

### Responsive experience
All Water Treatment pages and workflows must be mobile-first and responsive across phones, tablets, laptops, and desktops. This includes forms, lists, job/stock workflows, report filters, and PDF preview.

## 5.5 Validation already reported for the baseline

The following passed on the rebased baseline commit in a fresh sandbox checkout:

- Migration release tests: 17 passed.
- Development migration verification/checksum tests: 10 passed.
- Business access/navigation checks passed.
- Water Treatment UI tests: 5 passed.
- TypeScript validation passed.
- Targeted ESLint passed.
- Next.js production build passed.
- Vercel Preview reported READY.

These results validate the baseline foundation, not every unfinished workflow in Section 5.4. Re-run checks after code changes and add end-to-end tests for the complete workflow.

## 5.6 Completion gate before PR #22 becomes ready

- Quotation create/edit/confirm/PDF tested.
- Quotation-to-Sales-Order conversion tested.
- All three Sales Order types tested.
- Job Card lifecycle tested.
- Advance payment and cheque-clearing rules tested.
- Stock issue and return quantities reconcile with inventory.
- Reports match known transactions and selected periods.
- Tenant, center, RLS, permissions, and disabled-entitlement behavior tested.
- Migration manifest and checksums verified.
- Responsive QA completed across all key screens.
- TypeScript, lint, unit/integration tests, and production build pass.
- PR #22 description updated with evidence and remaining limitations.

---

# 6. Shared Bank catalog and master data

## 6.1 Shared Bank catalog — Production state

The shared bank catalog migration is recorded as migration 067 and was included in the known Production history.

Operational lesson:

- A change that adds bank master data or catalog functionality must be promoted through the reviewed migration/release process.
- Do not manually patch Production to make a local Development feature appear.
- Verify the catalog records and application permissions in the target environment after release.

## 6.2 Master-data import requirements discussed

Supplier/customer/product workflows have included requests for:
- Custom fields on supplier master records.
- Bulk Excel import.
- Product and inventory master data setup.
- Purchase order workflow and printable purchase documents.

These are feature requirements; each must be checked against the current code before assuming it is implemented.

---

# 7. Demo business setup and purchase-order readiness

## 7.1 Latest demo data task — Pending verification

A recent request concerned the demo business:

- Business code: `demo_008`
- Organization ID supplied in the request: `31778b41-b2a8-4520-ba42-dd16ea28dd01`
- Requested catalogue: approximately 10 vegetable/fruit products.
- Goal: make the products visible in the application and have the database ready for the customer to create a Purchase Order.

The user reported that the products were not visible in the UI and asked for the database to be set up so that a customer could enter a Purchase Order.

**Status:** The conversation context does not prove that the final product seed, product visibility issue, or Purchase Order readiness was successfully completed. Treat this as an open customer-onboarding task until verified in the live Development/demo database and UI.

## 7.2 Verification required before handing the demo to the customer

1. Verify the business/organization ID and that the logged-in demo user belongs to that tenant.
2. Inspect the product master tables and required fields from the current schema; do not guess the table shape.
3. Check organization, center, product category, unit-of-measure, active status, and any module/permission requirements.
4. Insert or repair seed data using the repository's established seed/migration approach, not ad hoc Production SQL.
5. Verify the products are returned by the same query/RLS context used by the UI.
6. Confirm product search and selection in the Purchase Order creation form.
7. Create a test Purchase Order only in the demo/Development environment, then verify lines, quantities, prices, totals, and status.
8. Do not tell the customer it is ready until the UI flow has been tested using a demo user with the same access level.

A database row existing is not sufficient proof that an item is selectable in the UI. Verify both the database and application query/access path.

---

# 8. Other ERP module requirements discussed

These are additional project requirements gathered from related CenterPro discussions. They are not all confirmed as implemented.

## 8.1 POS
Roles and intended behavior:
- Distributor can view shops' stock details.
- Shop owner can sell items and add products to stock.
- Admin can manage users and Admin/Cashier roles.
- Sales calculator, stock reduction, expiry reminders, and inventory management are required.

## 8.2 Farmer / Farm Services
A Farmer module and Farm Services routes/products were discussed. Continue to follow the module entitlement, permission, tenant, and center-access conventions. Confirm the existing code before creating duplicate module registrations or routes.

## 8.3 Manufacturing
Manufacturing scope includes BOMs, production orders, material consumption, drying, packing, costing, by-products, and stock-lot handling. Preserve the FIFO and stock audit decisions described in Section 4.

## 8.4 Water Treatment
Water Treatment is handled separately in Section 5 and must stay on its own feature branch until complete.

---

# 9. Testing and deployment rules

Before any feature PR is merged:

- Run the relevant unit and integration tests.
- Run TypeScript validation.
- Run relevant ESLint checks.
- Run the production build.
- Run database migration plan and verification checks.
- Inspect tenant/RLS/permissions for affected tables and server actions.
- Verify Preview deployment with realistic data.
- Confirm the PR base branch is correct.
- Ensure the PR diff does not contain unrelated work or accidental secrets/config changes.

Before Production release:

- Confirm the intended commits are in `main` through the agreed PR flow.
- Compare `development` and `main` and review all commits/files, especially while they are out of sync.
- Confirm migration history and checksums against Production.
- Confirm backup and restore readiness.
- Review any data correction or stock movement separately from schema deployment.
- Apply migrations only through the approved release process.
- Verify deployment and a safe post-release smoke test.
- Do not use real customer transactions or stock adjustments as test fixtures.

A passing Vercel Preview/build does not prove that a database migration has been applied, that Production data is correct, or that a complete business workflow works.

---

# 10. Remote branch cleanup record

A previous cleanup review identified the following branches as exact merged-commit candidates at that time.

### Previously verified as merged candidates

Merged into Development:
- `feature/dry-paddy-process`
- `feature/milling-fifo-auto-consumption`
- `feature/production-migration-workflow`
- `feature/release-readonly-verifier`
- `feature/shared-bank-master`
- `fix/shared-bank-migration-test`
- `fix/release-supabase-ca`
- `fix/dev-migration-line-ending-checksum`

Merged into main:
- `feature/production-backup-and-deploy-gate`
- `fix/production-backup-supabase-cli-args`
- `fix/production-backup-cli-usage`
- `chore/remove-build-gate-and-backup-verify`
- `fix/drying-fifo-auto-consumption-main`

**Status:** The previous review found these safe candidates based on their heads matching merged PR commits, but the remote branches were not deleted. Recheck before deleting because branch refs can move.

### Keep / do not delete without another review

- `feature/water-treatment-phase1` — active Water Treatment work.
- `fix/drying-fifo-auto-consumption-development` — PR #21 is open.
- `fix/drying-fifo-auto-consumption` — PR #19 closed unmerged; inspect unique content first.
- `fix/drying-fifo-auto-consumption-release` — previously retained as a Water Treatment source/backup branch.
- `fix/release-gate-safe-diagnostics` — previously identified as containing a unique commit.

No branch deletion should be done solely from this historical list; confirm current PRs, refs, and unique commits immediately before cleanup.

---

# 11. Current priority order

This is a practical ordering based on the open work and current branch state, not authorization to merge or deploy.

1. **Customer demo readiness:** resolve the `demo_008` product visibility and Purchase Order setup. Verify in the demo UI, not only with SQL.
2. **Drying FIFO integration path:** review PR #21 and its overlap with the already-merged Production PR #20. Ensure Development history is correct without applying duplicate Production changes.
3. **Branch reconciliation:** investigate why `development` is 13 commits behind `main`. Plan a reviewed reconciliation; do not force-sync.
4. **Water Treatment:** continue its remaining workflows only in `feature/water-treatment-phase1`; keep PR #22 Draft until complete.
5. **Release cleanup:** review old branch candidates only after active PR and branch dependencies are clear.

When working on one item, do not mix unrelated changes into its branch or PR.

---

# 12. New chat / developer handoff procedure

At the start of a new session:

1. Read this project-wide document.
2. Read [WATER_TREATMENT_FUTURE_PLAN.md](https://github.com/infoaxonlk-hub/centerpro-erp/blob/feature/water-treatment-phase1/WATER_TREATMENT_FUTURE_PLAN.md) as an additional Water Treatment-specific reference when working on that module.
3. Query the live PR and branch heads. This document is a snapshot, not a live dashboard.
4. Run `git status` and preserve local uncommitted work.
5. Identify the requested task and use the correct feature branch.
6. Inspect current schema, migration history, and relevant code before writing SQL or changing business logic.
7. State what is already implemented, what is not, and what will be changed.
8. Test the specific workflow and record actual results.
9. Do not merge, migrate, or deploy without the required review and approval.

Suggested safe starting commands:

```bash
git status
git fetch origin
git branch --show-current
```

Then switch to the correct branch only after checking the working tree and preserving any local changes. For Water Treatment:

```bash
git switch feature/water-treatment-phase1
git pull --ff-only origin feature/water-treatment-phase1
```

For another feature, use its own branch rather than reusing the Water Treatment branch.

---

# 13. Core project rule

**Keep features isolated, keep tenant and migration history safe, validate complete business workflows, and promote changes through feature → development → main → Production.**

**Never confuse a requested change with an implemented change, a passing build with a database release, or a Draft PR with approval to merge.**
