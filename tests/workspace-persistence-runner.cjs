const { spawnSync } = require('node:child_process');
const { mkdtempSync, mkdirSync, renameSync, rmSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const electron = require('electron');

const root = mkdtempSync(join(tmpdir(), 'orbita-restart-'));
try {
  for (const name of ['uno', 'dos']) mkdirSync(join(root, name));
  for (const stage of ['write', 'read', 'repair']) {
    if (stage === 'repair') renameSync(join(root, 'uno'), join(root, 'uno-movido'));
    const run = spawnSync(electron, ['dist/desktop/tests/workspace-persistence-desktop.cjs'], {
      stdio: 'inherit', timeout: 60_000, env: { ...process.env, ORBITA_TEST_PROFILE: root, ORBITA_TEST_STAGE: stage },
    });
    if (run.error) throw run.error;
    if (run.status !== 0) throw new Error(`Falló la etapa ${stage}: ${run.status}`);
  }
} finally { rmSync(root, { recursive: true, force: true, maxRetries: 12, retryDelay: 150 }); }
