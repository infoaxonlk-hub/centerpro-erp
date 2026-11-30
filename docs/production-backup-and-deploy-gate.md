# Production backup and deployment gate

## Backup

Supabase Free does not include managed daily database backups. This utility writes a local backup containing:
- PostgreSQL custom roles, schema, and table data.
- Storage bucket settings and the Storage objects found during the backup.
- A manifest and SHA-256 checksums.

The Supabase CLI deliberately excludes platform-managed schemas (including Auth and Storage) and extension-owned objects. This is not a complete project snapshot: Auth users/configuration, extension installation/configuration, Storage RLS policies, project settings, secrets, Edge Functions, and other platform configuration must be handled separately. Passwords for custom database roles are not included in the role dump and must be set separately on the recovery project.

The database exports (roles, schema, data) and Storage downloads happen as separate operations; this is not a single point-in-time snapshot. For a consistent recovery point, schedule the backup during a quiet period and pause application writes/uploads until the command finishes.

### Prerequisites

- Vercel CLI installed and authenticated to the InfoAxon team.
- This repository linked to the `centerpro-erp` Vercel project (run `vercel link` once if needed).
- Supabase CLI on PATH and Docker running for the database dump.
- PostgreSQL client tools (`psql`) for restore.

The production connection URL and service-role key are stored as Vercel sensitive environment variables. Do not copy them into chat, commit them, or try to pull them to a file. Use `vercel env run` to pass the production environment directly to the backup process without writing the secrets to disk. Vercel documents this command for running subprocesses with selected project environment variables: https://vercel.com/docs/cli/env.

The source connection values must identify the production project:
- `CENTERPRO_RELEASE_PROJECT_REF`
- `CENTERPRO_RELEASE_DATABASE_URL`
- `NEXT_PUBLIC_SUPABASE_URL`
- `SUPABASE_SERVICE_ROLE_KEY`

### Commands (PowerShell)

Run from the repository root:

~~~powershell
vercel env run -e production -- npm run db:backup:prod
~~~

The command prints the local backup folder, for example `backups/production/<timestamp>`. Verify that exact folder:

~~~powershell
vercel env run -e production -- npm run db:backup:verify -- .\backups\production\<timestamp>
~~~

Backups are stored under `backups/production/`, which is ignored by Git. The files are created with owner-only permissions on POSIX systems. Copy successful backups to a separate encrypted/off-site location. A backup on the same PC is not disaster protection.

## Restore to a separate recovery project

Restore is intended only for a separate, empty recovery project. The script refuses to restore to the source project recorded in the backup manifest and checks that the recovery project's `public` schema has no non-extension tables, views, or sequences before starting the database restore.

Do not use the existing populated `centerpro_staging` project as the restore target.

Create a local file named `.env.recovery.local` in the repository root. It is ignored by Git. Put only the recovery project's values in this file:

~~~dotenv
CENTERPRO_RESTORE_TARGET_REF=<recovery-project-ref>
CENTERPRO_RESTORE_DATABASE_URL=<recovery-project-connection-string>
CENTERPRO_RESTORE_SUPABASE_URL=https://<recovery-project-ref>.supabase.co
CENTERPRO_RESTORE_SERVICE_ROLE_KEY=<recovery-project-service-role-key>
CENTERPRO_RESTORE_CONFIRM=<recovery-project-ref>
~~~

Do not reuse production credentials. The script loads `.env.recovery.local` locally while values supplied by `vercel env run` retain precedence.

The database URL must identify that recovery project: either its direct `db.<project-ref>.supabase.co` or `db.<project-ref>.supabase.com` host, or its project-scoped Supavisor pooler host with username `postgres.<project-ref>`.

Then run:

~~~powershell
vercel env run -e production -- npm run db:restore:prod -- .\backups\production\<timestamp>
~~~

Restore writes roles, schema, data, bucket settings, and files to the recovery project. Before importing the schema it revokes default table grants to `anon` and `authenticated` in `public`, following Supabase's CLI restore guidance. It does not delete files that already exist there. The project-level Storage upload limit and bucket restrictions can prevent a restore when the recovery project has lower limits than the source. Verify bucket settings, RLS policies, Auth, extensions, secrets, Edge Functions, and real application flows before using the recovery project.

A successful checksum verification proves the local backup files have not changed; it does not prove that the database and Storage can be restored. Recovery is not validated until the restore has been tested on a separate project.

## Deployment gate

Routine production code/UI builds do not connect to the database. For a migration-coupled production build, set `CENTERPRO_ENFORCE_RELEASE_GATE=true` so `production-build-gate.mjs` runs read-only release ledger verification. Leave it unset/false for routine code-only deployments.

Migration SQL must still be applied and verified through the reviewed release workflow before deploying code that depends on it. Do not use the routine deploy path for a schema-dependent release.
