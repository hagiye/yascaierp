# QA results — Prompt 20

Date: 1 December 2026 (Africa/Nairobi).

## Deterministic isolated PostgreSQL coverage

The existing isolated suite covers:

- Confirmed order through production acceptance and immutable order transitions.
- Material reservation/issue, shortage, procurement, Finance approval, receipt and incoming QC.
- Manufacturing stage gates, missing/pending/failed QC, hold, rework, retest and QA authority.
- Insufficient stock, duplicate reservations, concurrent requests, duplicate approval/shipping and over-shipping.
- QA release authority, pre-delivery receipt and partial/full shipment.
- Forecast consumption, MRP, planning/cash assumptions and capacity evidence.
- Notification recipient isolation and delivery retry.
- Report role-filtered datasets and exports were added as an isolated HTTP harness.
- Attendance reconciliation and role checks were added as an isolated HTTP harness.

## Actual commands

| Command/check | Actual result |
|---|---|
| `npm run db:up` | Failed: Docker Desktop Linux engine unavailable at `npipe:////./pipe/dockerDesktopLinuxEngine` |
| `npm run db:status` | Failed: PostgreSQL unavailable at `127.0.0.1:55432` |
| `npm run test:db` | Failed: isolated PostgreSQL connection refused at `127.0.0.1:55432` |
| `npm run db:validate` | Passed |
| `npm run db:generate` | Passed |
| API typecheck | Passed |
| API unit tests | Passed: 29/29 |
| Shared tests | Passed: 30/30 |
| Web tests | Passed: 75/75 |
| `npm run lint` | Passed, zero warnings |
| `npm run build` | Passed |
| Browser E2E | Not run: no shared browser connection; PostgreSQL/Docker unavailable |

## Evidence limitations

The isolated database suite could not create or migrate a test database. Unit and build passes do not substitute for PostgreSQL locking, migration, trigger, transaction or HTTP integration proof. No unexecuted database/E2E result is reported as passed.
