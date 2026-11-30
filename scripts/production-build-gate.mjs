import { run } from './release-migrations.mjs';

// Ordinary code/UI deployments must not require a live database connection.
// Set CENTERPRO_ENFORCE_RELEASE_GATE=true only for a migration-coupled production release.
if (process.env.CENTERPRO_ENFORCE_RELEASE_GATE === 'true') {
  try { await run(['verify']); }
  catch {
    console.error('Production migration verification failed. Migration-coupled publication blocked.');
    process.exitCode = 1;
  }
}
