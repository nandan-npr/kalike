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
const runNpm = (args) => {
  const result = spawnSync(npmCommand, args, {
    cwd: process.cwd(),
    env: process.env,
    stdio: 'inherit',
  });
  if (result.error) {
    console.error('[staging-seed] command failed to start:', result.error.message);
    process.exit(1);
  }
  if (result.status !== 0) process.exit(result.status ?? 1);
};

runNpm(['--prefix', 'server', 'ci', '--include=dev', '--no-audit', '--no-fund']);
runNpm(['--prefix', 'server', 'run', 'seed:roadmaps']);
