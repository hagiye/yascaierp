# Authentication and role permissions (Prompt 03)

## Local use

```powershell
npm run db:up
npm run db:migrate
npm run seed:dev
npm run dev
```

Open **http://127.0.0.1:5173/login**, matching API `WEB_ORIGIN`. The explicit local seed creates one active account for each of the ten roles and writes randomly generated passwords to `apps/api/.dev-accounts.json`. This file is ignored by source control; do not share or commit it. All accounts are labeled DEVELOPMENT ONLY / DEMO/UNAPPROVED. There is no source-controlled default password. Rerunning the seed rotates those passwords, restores exactly the account's named role, revokes old sessions and appends audit records. No seed runs automatically.

The seed requires `NODE_ENV=development` and a localhost database URL. It refuses to overwrite non-development users. Authentication rejects development-only users and their sessions whenever `NODE_ENV=production`, even if those database records have been copied. No production account bootstrap/reset/user-management API is provided in this milestone.

After login, My Work shows assigned roles and server-filtered module links. The sidebar and direct frontend routes enforce the same permission policy for navigation. Business pages remain explicitly labeled placeholders. Notifications remain the Prompt 17 placeholder. User-menu Sign out revokes the server session and clears frontend query caches.

## API contract

| Endpoint | Access | Result |
| --- | --- | --- |
| `GET /api/health`, `GET /api/ready` | Public | Existing liveness/database readiness |
| `POST /api/auth/login` | Public, exact trusted Origin required | Strict shared Zod email/password payload, session envelope and HttpOnly cookie |
| `GET /api/auth/me` | Valid active session | Public user fields, current roles/permissions, CSRF token, expiry |
| `POST /api/auth/logout` | Valid session, Origin and `X-CSRF-Token` | Revokes session, expires cookie, returns 204 |
| `GET /api/workspace` | Valid active session | Role-filtered module links; no invented counts or task records |

Session envelopes are validated by shared Zod schemas. Passwords, password hashes and raw session cookies are not returned as JSON. Invalid credentials, nonexistent accounts and disabled accounts return the same 401 message. Unknown login fields (including client-supplied roles) are rejected with 400. All guarded responses use `Cache-Control: no-store`.

## Session security

- Passwords use Node's asynchronous scrypt with a random 16-byte salt, N=32768, r=8, p=3, a 64-byte derived key and timing-safe comparison. The hash format fixes supported parameters to prevent attacker-controlled cost escalation. New seeded passwords contain 32 random base64url characters. Password hashing accepts 12-128 characters; login accepts historical nonempty passwords up to 128 characters.
- Sessions use 32 cryptographically random bytes. Only the SHA-256 token digest is persisted. A separate random CSRF token is stored with the session and returned to the signed-in frontend; it is not a bearer authentication credential. No session credentials are stored in localStorage/sessionStorage or readable cookies.
- Local HTTP uses the host-only `yascai_session` cookie. Production uses `__Host-yascai_session` with Secure, HttpOnly, SameSite=Strict, Path=/ and no Domain attribute. Production configuration requires an HTTPS frontend origin. TLS termination/hosting remains the separately authorized pilot milestone.
- Expiry is absolute, default 8 hours, configured by `SESSION_TTL_SECONDS` (60-86400). Expired/revoked sessions and inactive users are rejected on every request. Database triggers prevent token/subject/expiry changes and session reactivation. Successful login rotates any existing cookie session. Role assignments are read fresh on every protected request, including their revocation timestamps.
- Every unsafe method requires an exact `Origin` match; authenticated unsafe methods also require the session's `X-CSRF-Token`. The login-origin check prevents login CSRF. CORS allows credentials only for configured `WEB_ORIGIN`. Use the same host (127.0.0.1 or localhost) consistently; change `WEB_ORIGIN` if deliberately using another origin.
- Login attempts use atomic PostgreSQL fixed-window counters: 10 per normalized account email and 100 per network address per 15-minute bucket. Keys are SHA-256 digests, not raw email/IP. Over-limit requests return 429. Forwarded client-IP headers are not trusted; proxy trust must be configured explicitly during deployment hardening. Counters can throttle users behind a shared proxy and account limits can be targeted for denial of service; tune with a reviewed deployment policy.
- Login/session creation and logout/revocation append audit entries in the same transaction. Audit rows contain no passwords, cookie tokens or CSRF values. Unknown-login attempts are counted but do not fabricate an actor for the existing actor-required audit model.

Inactive/expired sessions and old throttle rows require an operational retention/cleanup policy before pilot deployment. No cleanup worker, MFA, account recovery, password-change UI, idle timeout or external identity provider is claimed here.

## Backend authorization

`AccessGuard` is registered once with Nest's `APP_GUARD`. Every route is denied unless explicitly marked `@Public()`, `@Authenticated()` or `@RequirePermissions(...)`. Signed-in callers receive 403 for missing policies or permissions; unauthenticated callers receive 401. All permissions listed by `@RequirePermissions` are required. `@Authenticated()` grants only common signed-in access; never use it for a privileged business mutation.

Future business endpoints must declare the specific permission on their controller method and enforce record/state rules transactionally in the service. Shared policy helps keep frontend menus consistent; only backend enforcement authorizes writes. Existing write endpoints are login and logout. There are no role-editing or business-approval endpoints in Prompt 03.

| Role | Mutation authority defined for later modules |
| --- | --- |
| MARKETING | `orders.create` |
| PRODUCTION | `manufacturing.execute` |
| PROCUREMENT | `procurement.request` |
| FINANCE | `finance.approve` |
| QC_TECHNICIAN | `qc.review` |
| QA_MANAGER | `qa.release` |
| DISPATCH | `shipping.confirm` |
| STORE | Read workspace; stock mutation permissions will be added with those actions |
| GENERAL_MANAGER | Read access; no implied specialist approvals |
| ADMIN | Read access; no implied Finance, QC or QA approval |

Roles combine by union of explicit permissions. ADMIN may inspect QA pages but cannot release a batch unless the same user also has an active QA_MANAGER assignment. Production cannot review mandatory QC through its Production role. Financial and future attendance placeholders are limited to the configured read roles. Attendance-specific HR roles remain Prompt 19.

HTTP tests register tiny permission-probe controllers **only in the test module** to prove direct POST access is blocked for unauthorized roles. These handlers do not approve a batch, move stock or spend funds and are not registered in the shipped application.

The implementation follows [Nest global guard guidance](https://docs.nestjs.com/guards) and [OWASP session-management guidance](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html). Final verification evidence is in [Prompt 03 verification](prompt-03-verification.md).

With both apps running after seeding, run `npm run test:auth-smoke` for a live API/proxy check. It reads local credentials without printing them.
