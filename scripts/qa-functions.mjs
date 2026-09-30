import { spawnSync } from 'node:child_process';

const result = spawnSync('node', ['scripts/qa-netlify-clean.mjs'], {
  stdio: 'inherit',
  shell: false,
  env: process.env,
});

if (result.error) {
  console.error(result.error);
  process.exit(1);
}

process.exit(result.status ?? 1);
