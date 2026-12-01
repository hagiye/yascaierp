# Known limitations

## Docker and infrastructure evidence

The current development host could not run Docker or PostgreSQL on the configured isolated port. Container start, migration deployment, backup restore and browser E2E are therefore not claimed as executed.

Static pilot-package verification and application unit/build checks can pass without proving container or database behavior.

## Unapproved manufacturing

Seed BOM ratios, production stages and QC limits are DEMO/UNAPPROVED. They cannot authorize real production, yield, lot release or shipment.

## Integrations

- No live YASCAI Odoo integration or replacement is implemented.
- No live ERP accounting posting is implemented.
- No supplier portal or EDI integration is implemented.
- No biometric device adapter or payroll integration is implemented.
- Attachment/object storage remains a deployment integration.
- External mail/SMS delivery and a production report scheduler require additional operational implementation.

## Security and operations

TLS, external secret storage, centralized structured log ingestion, correlation middleware, SIEM monitoring and disaster recovery have not been independently approved or executed.

The runtime role grant script implements DML privileges but database privileges must still be reviewed against the deployed migration owner and PostgreSQL version.

## Test limitations

Unit/UI suites do not replace migration locking, concurrent database transactions or browser acceptance. The isolated database suite requires Docker/PostgreSQL and remains blocked until infrastructure is available.
