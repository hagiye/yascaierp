# Prompt 03 verification

Date: 26 November 2026 (Africa/Nairobi). Scope stops at authentication, RBAC and workspaces.

## Changed files

- `packages/shared/src/auth.ts`, `index.ts` and tests: strict login/session/workspace schemas, role enum, explicit read/action permissions and navigation metadata. ADMIN has no implicit specialist approvals.
- `apps/api/src/auth/*`: scrypt password hashing, persisted opaque sessions, cookie/CSRF handling, login/logout/me controllers, filtered workspace endpoint and global deny-by-default permission guard.
- `apps/api/src/config.ts`, `main.ts`, `app.module.ts`, `database.service.ts`: validated session configuration, credentialed exact-origin CORS, explicit public health methods and shared database provider.
- `apps/api/prisma/schema.prisma`, new migration `202611260003_authentication`: sessions, durable login throttles and session-integrity triggers. Earlier migrations are unchanged.
- `apps/api/scripts/seed-dev.ts`, API/root scripts and `.gitignore`: explicit local-only account seed, random ignored credentials, production rejection, audit and session revocation. No dependency additions.
- API tests and `tsconfig.test.json`: compile tests/seed scripts; explicit tsx test configuration for Nest decorators; HTTP permission probes only in test module.
- `apps/web/src/Auth.tsx`, `App.tsx`, `api.ts`, CSS and tests: login, protected routes, role menus, My Work, signed-in user menu, logout, session rechecks and cache removal.
- `scripts/auth-smoke.mjs`: live proxied authentication smoke check that never prints credentials or tokens.
- README, data-model extension, authentication guide and this report.

## Verification commands

Final executed results:

| Command | Result |
| --- | --- |
| `npm run lint` | Passed with zero warnings/errors, including the final smoke script |
| `npm run typecheck` | Passed for all workspaces, including API tests and seed |
| `npm test` | Passed: API 5, frontend 10, shared 3 (18 total); API tests passed again after the final scrypt work-factor update |
| `npm run build` | Passed for all workspaces; final API rebuild also passed |
| `npm run test:db` | Passed twice: 10 Node passes (9 subtests plus parent), zero failures/skips; empty deployment/redeployment and drift checks pass |
| `npm run db:validate` | Passed |
| `npm run db:migrate` | Authentication migration applied locally; earlier migrations preserved |
| `npm run db:status` | Passed; all three migrations applied |
| `npm run seed:dev` | Passed; ten development-only accounts created, credentials written to ignored apps/api/.dev-accounts.json |
| Production seed negative check | Expected rejection with NODE_ENV=production before database creation/access |
| Live app and smoke checks | Built API and Vite started; `npm run test:auth-smoke` and `npm run test:smoke` passed |

Database integration exercises actual Nest controllers/global guard and PostgreSQL sessions: 401 without login, invalid/missing Origin, unknown login fields/role injection, failed/unknown/disabled login, exact role permissions, deny-by-default routes, server-filtered links, ADMIN/Production/QC denial on QA-only POST, QA_MANAGER permission, Finance isolation, token hashing, CSRF rejection, logout revocation/replay denial, expiry, current role revocations, login rotation, production rejection of demo accounts/sessions, secure production cookie configuration, durable throttling and transactional login/logout audit rows. Test-only permission probes do not mutate business records and are never registered in the application.

Frontend tests cover login redirects/success/failure, password clearing, role-filtered navigation, unauthorized deep links, signed-in menus, logout/cache clearing, expired sessions and failed session checks. API/helper/shared tests cover password salts/verification, production configuration and ADMIN/QA/Finance separation. Prior schema integrity and partial-shipment tests remain included in the database suite.

## Corrections during verification

- Explicit test tsconfig was needed for Nest's legacy decorators in the integration test helper; scripts now specify it.
- A frontend type assertion used an unsupported Testing Library option; removed it.
- Frontend login/logout tests exposed removal of the active session query observer when clearing the entire cache. The implementation now cancels queries, removes business queries/mutation caches and updates the existing session query. All ten frontend tests then passed.
- Concurrent verification with the earlier milestone's still-running development watchers exhausted host memory. The identified workspace npm dev process tree was stopped; checks were rerun sequentially. One Stop-Process attempt failed; terminating the known workspace process tree succeeded. No unrelated application was stopped.
- Host npm still warns about the legacy `always-auth` configuration. Build annotation warnings in upstream Zod are unchanged from earlier milestones.

## Scope limits

Both local apps were left running for review at http://127.0.0.1:5173/login and http://127.0.0.1:3000. The live check uses the built API and Vite without TypeScript watch processes. Temporary integration databases were confirmed removed. An initial quoted-identifier account-count query failed under Windows argument handling; the stdin version was used for verification.

No production deployment or production accounts. No business approval endpoint is implemented; guard-probe tests establish authorization behavior for future actions, not the QC/release workflow itself. Account recovery, user/role administration, MFA, session-retention cleanup, deployment proxy policy and full browser visual/E2E audit remain future work. See [authentication guide](authentication.md) for the permission matrix and session policy.
