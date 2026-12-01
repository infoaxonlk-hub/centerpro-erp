# Water Treatment Module — Decisions & Future Plan

**Project:** CenterPro ERP  
**Branch:** `feature/water-treatment-phase1`  
**Last reviewed:** 2026-12-01 (Asia/Colombo)  
**Purpose:** Durable handoff document for continuing the Water Treatment work in a new chat or by another developer.

---

## 1. Non-negotiable Branch Decision

All unfinished Water Treatment work must remain on:

```text
feature/water-treatment-phase1
```

The module is not complete yet. Therefore:

- Do not merge this branch into `development` until the Water Treatment scope is complete and reviewed.
- Do not merge it directly into `main`.
- Do not release Water Treatment migrations to Staging or Production before the feature is complete and the release is explicitly approved.
- Keep unrelated features and fixes out of this branch. Work on them in their own branches.
- Keep PR #22 open as a Draft while development continues. Do not merge or close it unless the project owner explicitly changes this decision.

The intended release path remains:

```text
feature/water-treatment-phase1
              |
              |  complete + test + review
              v
         development
              |
              |  normal release review
              v
             main
              |
              v
          Production
```

## 2. GitHub and Deployment Snapshot

Repository: [infoaxonlk-hub/centerpro-erp](https://github.com/infoaxonlk-hub/centerpro-erp)

- Active feature branch: `feature/water-treatment-phase1`
- Baseline feature commit before this handoff document: `195a0ae5f16762527ec89d91da9e8381e08e0a9e`
- Baseline commit message: `Rebase Water Treatment phase 1 onto development`
- Development base commit at the time of the rebase: `0d100f05fb1c85f0c6ca776e2228492a10469095`
- Pull request: [#22 — feat(water-treatment): rebase phase 1 onto development](https://github.com/infoaxonlk-hub/centerpro-erp/pull/22)
- PR base: `development`
- PR head: `feature/water-treatment-phase1`
- PR state at last verification: Open, Draft, mergeable; not merged.
- Vercel Preview reported READY for the baseline feature commit: [Open Preview](https://centerpro-3cxzd15w7-infoaxonlk-hub.vercel.app)

This document is committed to the feature branch as a planning/handoff record. Re-check the live branch head, PR status, and deployment status before relying on this snapshot after the document commit.

## 3. Work Already Present in the Water Treatment Branch

The current Phase 1 foundation includes:

- Water Treatment module registration under Inventory.
- Module entitlement is disabled by default; navigation is hidden while the entitlement is disabled.
- Permission/access integration for the Water Treatment module.
- Plant registry pages and plant creation/editing flow.
- Plant details and append-only plant history records for installation, service, repair, maintenance, and inspection.
- Tenant, organization, center, customer-access, and RLS protections for the plant records.
- Water Treatment date handling for Asia/Colombo.
- Development migration verification/checksum support and related tests.

Do not assume that the full quotation-to-job-to-stock workflow is complete merely because the initial plant registry foundation exists.

## 4. Migration Numbering and Database Safety

The Water Treatment migrations on this branch are:

1. `070_water_treatment_module.sql`
2. `071_water_treatment_plants.sql`
3. `072_water_treatment_rls_access_fix.sql`

These numbers were selected to avoid reusing migration numbers already present in the shared environment history. The Development migration history already includes:

- `066_drying_process_support.sql`
- `067_shared_bank_catalog.sql`

Migration rules:

- Do not renumber or rewrite migrations that have already been applied to a database.
- Before adding a migration, inspect the current migration manifest and the migration history of the target environment.
- Preserve existing manifest entries and checksum conventions.
- Review SQL, RLS policies, tenant boundaries, permission gates, and rollback/recovery implications before release.
- The Water Treatment branch preparation did **not** apply its Water Treatment migrations to Staging or Production.

## 5. Remaining Water Treatment Scope

The following workflows are part of the intended module scope and must be completed and tested before the feature is considered ready for release.

### 5.1 Quotations

- Create quotations for Water Treatment work.
- Support separate item, quantity, and price fields.
- Use an A4 quotation layout with the company letterhead.
- Generate and persist a quotation number series.
- Allow quotations to be edited.
- Allow a confirmed quotation to be converted into a Sales Order.
- Provide PDF preview, export, and printing.

### 5.2 Sales Orders

Support the required Sales Order types:

- New plant
- Service
- Domestic

Verify quotation conversion, customer/plant references, pricing, status transitions, and tenant/center access.

### 5.3 Job Cards

- Create Job Cards from the appropriate Sales Order workflow.
- Support the required job information and status lifecycle.
- A job requiring advance payment must not start until the required advance payment is recorded and validated.
- Account for cheque-clearing handling when validating whether payment is available.
- Preserve links between quotation, Sales Order, Job Card, customer, plant, and payments.

### 5.4 Materials, Stock Issue, and Returns

- Issue materials against a Job Card.
- Deduct stock correctly when materials are issued.
- Record unused materials returned from the job.
- Restore returned quantities to the correct stock location and maintain stock-movement history.
- Validate quantities, available stock, permissions, and duplicate submissions.
- Make the workflow usable on mobile devices as well as desktop.

### 5.5 Reports

- Provide a report of services performed within a selected period.
- Respect organization, permitted center, and user access restrictions.
- Verify date boundaries and Asia/Colombo date handling.
- Provide useful filtering and print/export support where required.

### 5.6 Responsive UI and Documents

All module screens must work across phone, tablet, laptop, and desktop:

- Quotations
- Sales Orders
- Job Cards
- Stock issue and returns
- Reports
- PDF preview and print layouts

Keep touch targets accessible and interactions practical on mobile screens.

## 6. Testing and Completion Gate

Before changing PR #22 from Draft or merging the feature, verify at least:

- All relevant Water Treatment unit and integration tests pass.
- TypeScript validation passes.
- Relevant ESLint checks pass.
- Production build passes.
- Quotation → Sales Order → Job Card workflow is tested end to end.
- Advance-payment and cheque-clearing rules are tested.
- Stock issue and unused-material return movements are reconciled correctly.
- Reports are checked against known sample transactions and date ranges.
- Tenant isolation, RLS, permissions, entitlement-disabled behavior, and center access are tested.
- Migration manifest and checksums are consistent.
- A clean migration/release verification is completed for the intended target environment.
- Preview deployment is checked with realistic test data.

### Tests already reported as passing for the baseline feature commit

- Migration release tests: 17 passed.
- Development DB verification/checksum tests: 10 passed.
- Business access/navigation checks passed.
- Water Treatment UI tests: 5 passed.
- TypeScript validation passed.
- Targeted ESLint passed.
- Next.js production build passed.
- Vercel Preview reported READY.

These are results for the baseline commit noted above. Re-run the relevant checks after subsequent code changes. They are not proof that the unfinished workflows listed in Section 5 have been implemented or tested.

## 7. Suggested Development Sequence

1. Review the existing branch and current implementation before changing files.
2. Finish and test the quotation workflow and document layout.
3. Implement Sales Order creation and quotation conversion.
4. Implement Job Cards, payment validation, and cheque-clearing rules.
5. Implement material issue and return workflows with stock-movement validation.
6. Implement service-period reports and document export/print behavior.
7. Complete mobile/responsive QA across all Water Treatment screens.
8. Run full regression, security/RLS, migration, and build checks.
9. Update PR #22 with the final scope and test evidence.
10. Only when the module is complete and approved, merge the feature PR into `development`; follow the normal `development` → `main` → Production release process afterward.

This sequence is a planning order, not a claim that any unfinished step has already been implemented.

## 8. New Chat / Developer Handoff Checklist

At the start of the next work session:

1. Read this file first.
2. Inspect the current GitHub state of `feature/water-treatment-phase1` and PR #22. This document is a snapshot and may be out of date.
3. Check the local working tree before switching branches or pulling.
4. Use the feature branch for Water Treatment changes only.
5. Identify the next incomplete workflow in Section 5 and inspect the existing code/migrations before implementing it.
6. Run focused tests after each change, then run the full completion gate in Section 6.
7. Do not merge or deploy to Staging/Production without explicit release approval.

Suggested local commands:

```bash
git status
git fetch origin
git switch feature/water-treatment-phase1
git pull --ff-only origin feature/water-treatment-phase1
```

If the working tree contains uncommitted changes, inspect and preserve them before switching branches or pulling.

## 9. Operating Principle

**Finish Water Treatment in its own feature branch first. Keep the work isolated, test the complete business workflow, and only then move it through the normal release branches.**
