# Prompt 01 verification

Date: 26 November 2026 (Africa/Nairobi). Scope ends at Prompt 01.

## Delivered files

- Root npm workspaces, lockfile, strict TypeScript/ESLint configuration, root scripts, environment examples/ignore rules.
- `apps/web`: React/Vite shell, 14 explicit placeholder routes, responsive navigation, breadcrumbs, notification/user popovers, TanStack Query health/readiness with shared Zod validation, tests.
- `apps/api`: NestJS configuration, strict global ValidationPipe, CORS, loopback binding, liveness/readiness endpoints, PrismaPg database service, Prisma configuration/schema and HTTP/controller tests.
- `packages/shared`: exported health/readiness schemas and DTO types; correlated readiness states reject inconsistent responses.
- `docker-compose.yml`: PostgreSQL 17 Alpine, named persistent volume, healthcheck, loopback-only published port 55432.
- `scripts/setup-env.mjs`, `scripts/smoke.mjs`, README and this report.

## Actual results

| Command | Result |
| --- | --- |
| `node --version`, `npm --version` | 24.22.0, 11.19.1 |
| `npm view prisma version`, `npm view prisma@7 version --json` | latest tag 8.0.0-rc.36; newest stable 7.x 7.10.1 selected and pinned for CLI/client/adapter |
| `npm install --cache .npm-cache` | Passed with network access; lockfile generated |
| `npm run setup` | Passed; existing environments preserved |
| `docker compose config --quiet` | Passed |
| `docker compose up -d --wait postgres` | Passed with Docker access after moving from occupied ports 5432/5433 to 55432 |
| `docker compose ps` | Healthy, `127.0.0.1:55432->5432/tcp` |
| `docker compose exec -T postgres psql -U yascai -d yascai -c 'SELECT 1 AS ready;'` | Passed, returned 1 |
| `npm run lint` | Passed, zero errors/warnings |
| `npm run typecheck` | Passed in all three workspaces, including Prisma generation |
| `npm run db:validate` | Passed |
| `npm run db:migrate` | Passed, no migrations found or pending; business schema deferred to Prompt 02 |
| `npm run db:status` | Passed, database schema up to date |
| `npm test` | Passed twice: API 3, frontend 3, shared 1; total 7 tests |
| `npm run build` | Passed for shared, API and Vite frontend |
| `npm run dev` | Both apps started; Vite on 5173, Nest on 3000; watch compilation reported zero errors |
| `npm run test:smoke` | Passed with local network access: direct and proxied health/readiness returned 200 and exact expected JSON; frontend HTML returned 200 with title |
| `npm update effect --cache .npm-cache` | Installed override 3.22.5, audit reported zero vulnerabilities |

## Fixes and limits

Initial sandbox attempts could not access Docker or download Prisma's engine. Retried successfully with appropriate tool access. Initial smoke attempts from the network sandbox returned connection refused; the final check with local network access passed. Docker commands used `DOCKER_CONFIG=C:\yascai\.docker-local` to avoid the inaccessible user Docker configuration.

Local npm has `ignore-scripts=true`, so implicit `predev` preparation did not run. The root `dev` script now explicitly invokes `dev:prepare`, which was verified before app startup. npm emits a host configuration warning about `always-auth`; project commands still pass.

Prisma 7.10.1 pins Effect 3.20.0, which triggered three related high-severity audit entries (Effect and its dependents). The root override installs compatible patch 3.22.5; `npm ls effect` confirms the patched version. All checks were rerun after the patch. The Vite build reports two upstream Zod comment-annotation warnings; it succeeds and removes the ambiguous annotations.

Frontend tests cover endpoint/response validation, unavailable readiness, dashboard connection states, route navigation and header popovers. API tests cover liveness independence, readiness failure with no connection-detail leak, successful readiness invocation, invalid environment rejection and actual HTTP endpoint responses. Live smoke verifies the Vite proxy and real Prisma/PostgreSQL query. Browser automation, visual inspection, full responsive/accessibility audit and business-workflow tests were not run; business workflows are outside this milestone. No production deployment, business tables, accounts, recipes or sample business data were added. No remaining foundation blocker identified.
