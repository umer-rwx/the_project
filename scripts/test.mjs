// Runs Vitest from the folder's true path. On Windows a terminal opened at
// "d:\..." instead of "D:\..." makes Vitest load itself twice and fail.
import { spawnSync } from 'node:child_process';
import { realpathSync } from 'node:fs';

const cwd = realpathSync.native(process.cwd());
const { status } = spawnSync(
  process.execPath, ['node_modules/vitest/vitest.mjs', 'run', ...process.argv.slice(2)], { cwd, stdio: 'inherit' },
);
process.exit(status ?? 1);
