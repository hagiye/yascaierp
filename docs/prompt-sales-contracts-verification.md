# Sales and contracts verification

## 16 December 2026

### Migration

The sales/contract lifecycle migration was applied successfully:

- `202612160002_sales_contract_lifecycle`
- `npm run db:status -w @yascai/api`: 31 migrations found; database schema up to date.

The first migration deployment attempt reached a Node heap limit and was rerun with `NODE_OPTIONS=--max-old-space-size=4096`.

### Checks

- Prisma generate: passed.
- Prisma validate: passed.
- API typecheck: passed with `NODE_OPTIONS=--max-old-space-size=4096`.
- Web typecheck: passed with `NODE_OPTIONS=--max-old-space-size=4096`.
- API build: passed.
- Web production build: passed.
- Shared unit tests: 18 test files passed, 37 tests passed.

### Business review checkpoint

Marketing/Sales, Finance and Management must review the quotation revision, signed-contract authority, amendment authority and conversion rules before real customer commitments are entered.
