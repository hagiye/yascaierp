# Pilot administrator guide

## Provisioning

- Create named staff accounts. Do not use shared accounts.
- Assign least-privilege roles and revoke assignments when responsibilities change.
- Require independent approval roles for procurement, QC and release.
- Never add ADMIN to mandatory QA approval by default.

## Demo and seed controls

The development seed creates clearly marked accounts and fixtures. It refuses production mode and non-local database hosts. Remove or disable seed accounts before enabling any non-development environment.

Do not seed catalog or quality records into a real production database unless an approved data migration and YASCAI signatures are attached.

## Database operations

- Use the migration identity only for Prisma migrations and role grants.
- Use the runtime role for API application operations.
- Revoke application database privileges that are not explicitly needed.
- Review migration status before startup.
- Keep a pre-migration custom-format backup.
- Test restore into `yascai_restore`, not the live database.

## Runtime operations

- `/api/health`: process liveness.
- `/api/ready`: database readiness.
- Container restarts, PostgreSQL health and disk capacity require monitoring.
- Outbox delivery failures require operational review.
- Session expiration, revocation and login throttling should be observed in audit evidence.

## Retention and attachments

Set approved periods for:

- Audit entries
- Authentication sessions
- QC evidence and nonconformities
- Financial approvals
- Stock movements
- Shipment returns
- Notifications/outbox
- Report artifacts and exports

Attach durable malware-scanned object storage to evidence and attachments before a real production pilot. Deletion must preserve required immutable audit and quality history.

## Scheduled work

No production scheduler is accepted as operational in this package. Configure report and outbox jobs only after timezone, recipient, retry and monitoring sign-off.
