import assert from 'node:assert/strict';
import { test } from 'node:test';
import { TerminalSessionManager } from '../src/core/terminal/session-manager.cjs';

test('sin propietario no abre PTY y el cierre vacío es idempotente con drenaje acotado', async () => {
  const sessions = new TerminalSessionManager();
  await assert.rejects(sessions.create({ cols: 80, rows: 24, profile: 'cmd' }, () => false), { code: 'NOT_AUTHORIZED' });
  sessions.close('no-session', false); sessions.closeAll(); assert.equal(sessions.size, 0);
  const start = performance.now(); await sessions.drain();
  assert.ok(performance.now() - start >= 200, 'permite finalizar callbacks nativos antes de descargar el addon');
  assert.ok(performance.now() - start < 3000);
  sessions.closeAll(); await sessions.drain();
});
