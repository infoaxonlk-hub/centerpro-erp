# Production backup and deployment gate

## Free-plan backup

Supabase Free does not include managed daily database backups. This utility creates a local, off-platform backup containing:
- Custom Postgres roles, schema, and table data (Supabase-managed schemas are excluded by the Supabase CLI).
- Storage bucket definitions and every object downloaded from each bucket.
- A manifest and SHA-256 checksums for the backup files.

### Prerequisites
- Supabase CLI installed and available as `supabase` on PATH.
- Docker running (the Supabase CLI runs `pg_dump` in a container).
- PostgreSQL client tools (`psql`) for restore.
- Production environment variables set in the local shell; do not commit them or put them in source control:
  - `CENTERPRO_RELEASE_PROJECT_REF`
  - `CENTERPRO_RELEASE_DATABASE_URL` (production Postgres connection string)
  - `NEXT_PUBLIC_SUPABASE_URL`
  - `SUPABASE_SERVICE_ROLE_KEY` (secret/service role key)

### Commands (PowerShell)
```powershell
npm run db:backup:prod
npm run db:backup:verify -- .\backups\production\<timestamp>
```

Backups are written under `backups/production/`, which is ignored by Git. Copy completed backups to a separate encrypted/off-site location. A local backup on the same PC is not disaster protection.

## Restore

Restore is destructive and is only intended for a separate, empty recovery project. It is not a routine rollback command for the live production database.

Set the environment variables above to the recovery project's credentials, then explicitly confirm the target:
```powershell
$env:CENTERPRO_RESTORE_TARGET_REF = "<recovery-project-ref>"
$env:CENTERPRO_RESTORE_CONFIRM = "<recovery-project-ref>"
npm run db:restore:prod -- .\backups\production\<timestamp>
```

The restore command recreates bucket definitions and uploads backed-up objects with upsert. It does not delete objects created after the backup. Review bucket policies, file-size limits, MIME restrictions, Auth configuration, extensions, and application flows on the recovery project before using it. Supabase-managed schemas and platform configuration are not recreated by the database dump. A restore has not been validated until tested against a separate recovery project.

## Deployment gate

Routine production code/UI builds no longer connect to the database. For a release that introduces database migrations, set `CENTERPRO_ENFORCE_RELEASE_GATE=true` for that migration-coupled production deployment so `production-build-gate.mjs` runs the release ledger verification. Keep this variable unset/false for routine code-only releases.

Migration SQL must still be applied and verified through the reviewed release workflow before deploying code that depends on it. Do not bypass migration review or use the ordinary deploy path for a schema-dependent release.
