# Sales quotations, contracts and conversion

## Scope

The Sales & Payroll workspace now includes commercial quote, negotiation, signed-contract and amendment workflows:

- Quotation create, send, approve and reject decisions.
- Immutable quotation revision snapshots.
- Negotiation/meeting activity linked to the quotation.
- Signed-contract registration with HTTPS evidence, parties, commitment, currency and payment schedule.
- Append-only, numbered contract amendments.
- Conversion of an approved, unexpired quotation into a confirmed sales order only when the signed contract is active for the same customer.

## Enforcement

- Quotation and contract writes require server-side sales permissions.
- Contract signature/amendment requires `sales-extension.approve`.
- Quotation conversion requires `orders.create`.
- Signed-contract conversion also requires a matching customer contract, signed document URL and signed approval evidence.
- Quotation revisions and contract amendments preserve prior evidence and create audit entries.
- Idempotency keys prevent duplicate revisions, amendments and converted orders.
- Quotation totals use Decimal arithmetic and remain limited by an approved matching-currency credit profile.
- The existing confirmed-order state machine and database triggers continue to govern production acceptance and order transitions.

## Required business review

All data and actions in this UI are `DEMO/UNAPPROVED` until YASCAI Sales/Marketing, Finance and authorized Management define the real approval matrix, contract terms, signature evidence and amendment authority. No real customer commitment should be treated as production-authorized from demo records.
