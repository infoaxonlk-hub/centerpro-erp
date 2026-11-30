# Production backup and deployment gate

## Backup

Supabase Free does not include managed daily database backups. This utility writes a local backup containing:
- PostgreSQL custom roles, schema, and table data.
- Storage bucket settings and the Storage objects found during the backup.
- A manifest and SHA-256 checksums.

The Supabase CLI deliberately excludes platform-managed schemas (including Auth and Storage) and extension-owned objects. This is not a complete project snapshot: Auth users/configuration, extension installation/configuration, Storage RLS policies, project settings, secrets, Edge Functions, and other platform configuration must be handled separately.

The database exports (roles, schema, data) and Storage downloads happen as separate operations; this is not a single point-in-time snapshot. For a consistent recovery point, schedule the backup during a quiet period and pause application writes/uploads until the command finishes.

### Prerequisites

- Supabase CLI on PATH.
- Docker running for the CLI's database dump.
- PostgreSQL client tools (psql) for restore.
- Production credentials in the local shell. Never commit these values:
  - CENTERPRO_RELEASE_PROJECT_REF
  - CENTERPRO_RELEASE_DATABASE_URL
  - NEXT_PUBLIC_SUPABASE_URL
  - SUPABASE_SERVICE_ROLE_KEY

NEXT_PUBLIC_SUPABASE_URL must be the standard HTTPS project URL matching CENTERPRO_RELEASE_PROJECT_REF. CENTERPRO_RELEASE_DATABASE_URL must be that project's direct database URL or its project-scoped Supavisor pooler URL. The dump commands use the supported Supabase CLI `db dump --db-url` option.

### Commands (PowerShell)

~~~powershell
npm run db:backup:prod
npm run db:backup:verify -- .\backups\production\<timestamp>
~~~

Backups are stored under backups/production/, which is ignored by Git. Copy successful backups to a separate encrypted/off-site location. A backup on the same PC is not disaster protection.

## Restore to a separate recovery project

Restore is intended only for a separate, empty recovery project. The script refuses to restore to the source project recorded in the backup manifest.

Set these four variables to the recovery project's credentials. Do not reuse the production credentials:
- CENTERPRO_RESTORE_TARGET_REF
- CENTERPRO_RESTORE_DATABASE_URL
- CENTERPRO_RESTORE_SUPABASE_URL
- CENTERPRO_RESTORE_SERVICE_ROLE_KEY

The database URL must identify that recovery project: either its direct db.<project-ref>.supabase.co or db.<project-ref>.supabase.com host, or its project-scoped Supavisor pooler host with username postgres.<project-ref>. The Storage URL must be https://<project-ref>.supabase.co.

Then confirm the exact recovery project ref:

~~~powershell
$env:CENTERPRO_RESTORE_CONFIRM = $env:CENTERPRO_RESTORE_TARGET_REF
npm run db:restore:prod -- .\backups\production\<timestamp>
~~~

Restore writes roles, schema, data, bucket settings, and files to the recovery project. It does not delete files that already exist there. The project-level Storage upload limit and bucket restrictions can prevent a restore when the recovery project has lower limits than the source. Verify bucket settings, RLS policies, Auth, extensions, secrets, Edge Functions, and real application flows before using the recovery project.

A successful checksum verification proves the local backup files have not changed; it does not prove that the database and Storage can be restored. Recovery is not validated until the restore has been tested on a separate project.

## Deployment gate

Routine production code/UI builds do not connect to the database. For a migration-coupled production build, set CENTERPRO_ENFORCE_RELEASE_GATE=true so production-build-gate.mjs runs read-only release ledger verification. Leave it unset/false for routine code-only deployments.

Migration SQL must still be applied and verified through the reviewed release workflow before deploying code that depends on it. Do not use the routine deploy path for a schema-dependent release.
