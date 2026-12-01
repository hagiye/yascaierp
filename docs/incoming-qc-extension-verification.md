# Incoming QC extension verification

Date: 30 November 2026. Scope: the user-authorized React/NestJS adaptation, first incoming receipt/physical/laboratory/quantity-release slice. This is not live Odoo verification.

## Changes

- Shared strict schemas for receipt inspection location, physical observations, explicit quantity disposition and task/history DTOs.
- Prisma incoming task model, workflow version and decimal accepted/rejected quantities; additive migration with immutable completion and stock bounds. A separate forward migration aligns two existing timestamp defaults discovered by the migration-diff check.
- Receipt transaction creates both tasks and freezes approved laboratory criteria. Incoming service enforces physical-before-lab, independent review, immutable failures and quantity conservation; physical events reuse persistent audit/notification policies.
- Materials reservations/issues and planning openings use the accepted balance while preserving physical on-hand stock and immutable movements.
- Application/seed/test PostgreSQL sessions are pinned to UTC. A new persisted regression test deliberately uses a Nairobi-default database and verifies both the session timezone and exact stored timestamp.
- Existing MRP calendar iteration now advances by Nairobi calendar dates with a finite bound; unit regressions cover year boundaries, clipped weeks and leap days.
- Purchasing/Incoming QC UI records the location and examination, shows both tasks and quantity breakdown, prevents analyst self-review and submits explicit dispositions.
- Schema, unit, UI and persisted HTTP regression coverage; notification fixture paths use valid source deep links.
- README, master-prompt target decision and workflow/compatibility documentation.

Existing notification and reporting work was present before this task and is preserved. No unrelated source was staged or committed. New tests use DEMO/UNAPPROVED isolated fixtures, not production data or approved factory limits.

## Environment and execution

Observed Node v24.22.0 and npm 11.19.1. Docker startup was unavailable (engine pipe absent). PostgreSQL 15.8 binaries already on the host initialized a disposable cluster in ignored .tmp-qms-pgdata and bound only to 127.0.0.1:55439. No existing PostgreSQL cluster or regular application database was used. PostgreSQL 17 from Compose has not been tested in this session.

The test database harness creates a unique database, applies migrations, checks repeat deployment and schema drift, executes HTTP scenarios and removes that database. TEST_DATABASE_ADMIN_URL was set only for the test process. The temporary cluster has local-only trust authentication and contains isolated development fixtures; it must be stopped after verification.

Initial runs exposed a stale shared build, existing updatedAt migration drift, invalid notification fixture links and a forecasting HTTP failure. The stale build was rebuilt; drift is corrected by a forward migration; notification fixture links were corrected. The complete final result is recorded below after execution. An initial dashboard test missed its asynchronous health text under concurrent check load; its isolated rerun passed all eight tests without changing the application/test assertion.

The forecasting failure was reproduced on a fresh test database: Prisma datetime arguments were interpreted in the non-UTC database timezone, shifting canonical Nairobi boundaries. UTC connection options fix the underlying timestamp handling for the API, seed scripts and test client. Once that gate passed, the existing MRP iterator stalled by repeatedly converting the next Nairobi boundary to the previous UTC calendar date. That test process was stopped; it is not counted as a successful run. The calendar helper now advances by local dates and is bounded, with dedicated regression tests. Temporary diagnostic code was removed.

## Final results

Verification in progress. No final all-checks-pass claim is made until the command results are recorded here.

## Acceptance coverage

Persisted HTTP checks exercise: quarantined receipt plus two tasks; mandatory physical PASS; denied unauthorized physical/lab entry; immutable examination and measurement history; failed lab cannot release; independent analyst/reviewer; explicit conserved quantities; receipt/review retries; partial available-stock/shortage arithmetic; rejected/held stock unavailable; concurrent reservations cannot exceed acceptance; issues consume accepted stock only; failed physical inspection blocks lab and reservation; physical failure notification reaches QA; unchanged manufacturing, stage QC, QA release, warehouse and shipping regressions.

UI checks include Store physical examination, QC lock before physical approval, separate reviewer quantity form, analyst self-review restriction and legacy workflow compatibility. No browser E2E or visual audit is claimed; component tests run in JSDOM.

No company-system deployment, live data migration, machine access, financial posting, QA SOP approval or backup/restore exercise occurred. Open scope and operational limitations are documented in incoming-qc-extension.md. Stop after this slice.
