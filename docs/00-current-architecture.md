# Phase 0 — Current architecture
Date: 2026-11-30. Status: documented repository inspection; live Odoo discovery blocked.

## Evidence and boundaries
The request is to implement the master prompt step by step. Its first phase is discovery. Its Odoo target conflicts with the existing NestJS architecture in AGENTS.md and implementation.md; neither file was silently replaced. Phase numbers here refer to prompt.md, not numbered playbook prompts.

Repository: apps/web (React/Vite/TypeScript), apps/api (NestJS/TypeScript), packages/shared (Zod), scripts (setup and HTTP smoke tools), docs, Prisma schema and migrations. Root package.json defines npm workspaces and lint/typecheck/test/build/database commands. apps/api/src/app.module.ts registers the ERP domain modules. PostgreSQL 17 is configured in docker-compose.yml on loopback port 55432 with a persistent volume. Prisma CLI/client/adapter are pinned to 7.10.1. Observed runtime: Node v24.22.0, npm 11.19.1.

No Odoo manifest, configuration or source was found in the repository inventory. Odoo version, edition, installed standard/custom modules (including pre_mrp and mrp_staging), licenses, ORM inheritance, live records, companies and hosting are unknown. No live machine interface or accounting ledger was inspected. Existing screens/source are not proof that live business workflows work.

Existing notification changes and reporting source/migration are dirty/untracked work in progress. They were preserved; no completion or deployed migration is inferred. See [prior QMS analysis](qms-discovery-gap-analysis.md) for source-level findings.

## Target and decision

Subsequent decision on 2026-11-30: the user confirmed no Odoo path is available and authorized adapting the specification to this MVP. D01 is resolved for local extension; the Odoo findings above remain unverified. See [the incoming QC extension](incoming-qc-extension.md) for the authorized first slice and compatibility boundary.
The master prompt requires the existing Odoo PostgreSQL/ORM to remain authoritative, including one accounting ledger. This checkout is not established as that system. No parallel ledger, Odoo scaffold or machine controller will be introduced here. Decision D01 in [the register](09-post-acceptance-defect-and-enhancement-register.md) blocks implementation.

Company-controlled staging must supply sanitized Odoo source/configuration, module states, supported interfaces and an isolated restored database before installed capability verification. Do not send credentials in chat or commit them.

## Verification
Static source inventory and targeted inspection completed. Existing tests have not been rerun in this documentation phase. Historical reports remain historical; no financial or live operational capability is certified.

