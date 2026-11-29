# Prompt 09 verification

Date: 28 November 2026 (Africa/Nairobi). Stage QC/failure handling completed before Prompt 10. The user explicitly requested sequential implementation through Prompt 10.

Changed: shared quality DTOs/tests; API quality module/service, migration `202611280009_stage_quality`, notification policies, application registration and database query deadline; React QC queue/checklist/reviews/dispositions/rework/history, client/tests and navigation; authenticated database quality tests and fixture reuse; quality workflow/checkpoint, README and data model.

Backend transactions enforce frozen approved mandatory criteria, exact methods, server-derived values, independent QC confirmation, batch holds, immutable failed evidence, QA dispositions, completed authorized rework, new numbered retests and explicit QA resolution. Database predicates and guards reject unsupported mandatory passes, review authority and disposition authority. The next stage remains blocked after a passing retest until its blocking NC is resolved.

| Command | Actual final result |
| --- | --- |
| `npm run test:db -w @yascai/api` | 16 checks including parent passed; no failures/skips |
| `npm test` | API 6, web 48, shared 15: 69 passed; no failures/skips |
| `npm run lint` | Passed |
| `npm run typecheck` | Passed all workspace and test types |
| `npm run build` | Passed |
| `npm run db:validate` | Passed |
| `npm run db:migrate` | Migration 09 applied locally |
| `npm run db:status` | All nine migrations up to date |

The disposable PostgreSQL suite proves migrations from empty, idempotent deploy, schema drift and cleanup. Direct API tests cover pending, failed, missing frozen checks, out-of-limit observations, incorrect methods, outcome injection, Production/Admin denial, combined Production/QC denial, incomplete rework instructions, unauthorized retest, concurrent/repeated attempts and reviews, retained failures, and successful continuation only after reviewed authorized retest plus QA resolution. Failure notifications persist to Production and QA. Missing-check corruption is simulated only in the disposable database, with its immutable trigger restored in finally. No such mutation endpoint exists.

Initial runs caught an out-of-range JavaScript sentinel sent to a PostgreSQL int stage filter; the filter boundary was corrected. A separate duplicate-procurement regression exposed the adapter's two-second query timeout expiring while awaiting a legitimate idempotency lock. The query deadline now matches the existing bounded 15-second business transaction (connection timeout remains two seconds). A deterministic three-second multi-query transaction and duplicate replay prove one execution and two successful identical results. Final checks ran sequentially after these fixes; failures were not counted as passes or skipped.

Non-failing npm configuration, pg deprecation, upstream Zod/Rollup and Vite bundle advisories remain. Browser E2E, visual/accessibility audit and live proxy smoke were not run. The [required QA Manager business checkpoint](quality.md) remains awaiting actual sign-off; automated test fixtures are isolated DEMO/UNAPPROVED examples. Incoming failed-lot disposition remains outside stage QC. No production deployment or company ERP migration.
