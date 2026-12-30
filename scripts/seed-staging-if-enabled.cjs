const { spawnSync } = require('node:child_process');

const expectedBranch = 'perf/scale-readiness-hardening';
const shouldSeed =
  process.env.KALIKE_SEED_STAGING === 'true' &&
  process.env.VERCEL_ENV === 'preview' &&
  process.env.VERCEL_GIT_COMMIT_REF === expectedBranch;

if (!shouldSeed) {
  console.log('[staging-seed] skipped; only the explicitly enabled KALIKE preview branch may seed.');
  process.exit(0);
}

const npmCommand = process.platform === 'win32' ? 'npm.cmd' : 'npm';
const result = spawnSync(npmCommand, ['--prefix', 'server', 'run', 'seed:roadmaps'], {
  cwd: process.cwd(),
  env: process.env,
  stdio: 'inherit',
});

if (result.error) {
  console.error('[staging-seed] failed to start the roadmap seeder:', result.error.message);
  process.exit(1);
}
process.exit(result.status ?? 1);
