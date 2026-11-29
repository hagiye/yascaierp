# Catalog test timing fix

27 November 2026 (Africa/Nairobi). Scope: resolve the catalog test failure blocking Prompt 05 verification. Prompt 06 remains unstarted.

## Evidence and change

The previous full test run timed out at Testing Library's default one-second async wait for the PET Adhesive heading; its failure snapshot still showed `Loading catalog...`. Before this change, running `npm run test -w @yascai/web -- src/Catalog.test.tsx` passed all six tests. This supports an intermittent timing failure under load rather than a consistently failing catalog operation; the exact host scheduling cause was not measured.

Changed only `apps/web/src/Catalog.test.tsx`: allow up to five seconds for the initial catalog heading, retaining all existing drilldown assertions. Added a controlled pending-promise regression that verifies the loading state, absence of premature records, and eventual product heading and detail link once the request resolves. No sleeps, automatic test retries, application changes or migrations were added.

## Actual verification

| Command | Result |
| --- | --- |
| `npm run test -w @yascai/web -- src/Catalog.test.tsx` (before change) | Passed, 6 tests |
| `npm test` (after change) | Passed: API 5, web 26, shared 7; 38 total, zero failures/skips |
| `npm run lint` | Passed |
| `npm run typecheck` | Passed all workspaces, including API test types |
| `npm run build -w @yascai/web` | Passed; existing upstream Zod/Rollup annotation warnings |

Database/migration checks were not repeated: this change affects only frontend tests. The preceding verification turn passed the 12 database checks, including empty-database migrations, schema drift and authenticated order workflow tests. API/root builds were not repeated for this test-only change; the preceding root build passed. Browser E2E was not run.

The reported verification blocker is resolved. Actual YASCAI QA/Production specification approval remains a separate business checkpoint; this fix authorizes no live production or deployment.
