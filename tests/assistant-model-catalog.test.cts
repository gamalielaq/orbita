import assert from 'node:assert/strict';
import { access } from 'node:fs/promises';
import { resolve } from 'node:path';
import test from 'node:test';
import { readCodexModels } from '../src/core/codex/model-catalog.cjs';
import { runCodexProbe, parseModelPage, type CodexProbeReport } from '../src/core/codex/probe.cjs';
import { CodexStdioClient } from '../src/core/codex/stdio-client.cjs';
import { catalogFailure, parseCodexModelsResult } from '../src/shared/assistant-api.js';

const fixture = resolve(__dirname, '../../../tests/fixtures/codex-app-server.cjs');

test('catálogo por el protocolo completo: solo metadatos, sin thread/turn y con cwd propio eliminado', async () => {
  let cwd = '';
  let report: CodexProbeReport | undefined;
  const result = await readCodexModels(new AbortController().signal, async (directory, options) => {
    cwd = directory;
    assert.equal(options?.checkOnly, true);
    report = await runCodexProbe(directory, { ...options, detect: async () => ({ executable: process.execPath, launcher: 'SECRET_LAUNCHER',
      source: 'native', version: '0.166.0', protocolSupported: true, appServerAvailable: true }),
      connect: () => new CodexStdioClient(process.execPath, [fixture, 'flow'], directory) });
    return report;
  });
  assert.equal(result.ok, true);
  if (!result.ok) throw new Error();
  assert.deepEqual(result.models.map(model => model.id), ['fixture-other', 'fixture-default']);
  assert.equal(result.models[1].isDefault, true);
  assert.equal(result.models[0].description, 'Descripción del catálogo de prueba');
  assert.equal(report?.threadCreated, false);
  assert.equal(report?.turnCompleted, false);
  assert.equal(report?.exit?.code, 0);
  assert.doesNotMatch(JSON.stringify(result), /SECRET|launcher|account|exit|thread|transport/);
  await assert.rejects(access(cwd), { code: 'ENOENT' });
});

test('valida el contrato de modelos y elimina campos ajenos o mensajes libres de errores', () => {
  const model = { id: 'codex-model', model: 'provider-model', name: 'Nombre real', description: '<texto literal>', isDefault: true, token: 'SECRET' };
  const result = parseCodexModelsResult({ ok: true, models: [model], account: { email: 'SECRET' } });
  assert.ok(result?.ok);
  assert.doesNotMatch(JSON.stringify(result), /SECRET|token|account/);
  assert.deepEqual(parseCodexModelsResult({ ok: false, code: 'AUTH_REQUIRED', message: 'SECRET' }), catalogFailure('AUTH_REQUIRED'));
  for (const value of [null, [], {}, { ok: true }, { ok: true, models: [model, model] }, { ok: true, models: [{ ...model, name: 3 }] },
    { ok: true, models: [{ ...model, id: 'bad\nname' }] }, { ok: false, code: '__proto__' }]) assert.equal(parseCodexModelsResult(value), null);
  assert.deepEqual(parseCodexModelsResult({ ok: true, models: [] }), { ok: true, models: [] });
  const pageModel = { ...model, displayName: model.name };
  assert.throws(() => parseModelPage({ data: [pageModel, pageModel], nextCursor: null }));
});

test('ausencia, autenticación y errores del proveedor se proyectan sin exponer el diagnóstico', async () => {
  const capture = async (mode: string) => readCodexModels(new AbortController().signal, (cwd, options) => runCodexProbe(cwd, {
    ...options, detect: async () => mode === 'absent' ? null : ({ executable: process.execPath, launcher: 'SECRET', source: 'native', version: '0.166.0', protocolSupported: true, appServerAvailable: true }),
    connect: () => new CodexStdioClient(process.execPath, [fixture, mode], cwd),
  }));
  assert.deepEqual(await capture('absent'), catalogFailure('UNAVAILABLE'));
  assert.deepEqual(await capture('missing-auth'), catalogFailure('AUTH_REQUIRED'));
  assert.deepEqual(await capture('rpc-error'), catalogFailure('FAILED'));
});

test('cancelación previa evita crear procesos y no publica un catálogo', async () => {
  const controller = new AbortController(); controller.abort();
  const result = await readCodexModels(controller.signal, async () => { throw new Error('No debe ejecutarse'); });
  assert.deepEqual(result, catalogFailure('CANCELLED'));
});

test('catálogo vacío no se sustituye por fixtures ni obliga a crear un thread', async () => {
  const result = await readCodexModels(new AbortController().signal, (cwd, options) => runCodexProbe(cwd, { ...options,
    detect: async () => ({ executable: process.execPath, launcher: 'fixture', source: 'native', version: '0.166.0', protocolSupported: true, appServerAvailable: true }),
    connect: () => new CodexStdioClient(process.execPath, [fixture, 'empty-catalog'], cwd),
  }));
  assert.deepEqual(result, { ok: true, models: [] });
});

test('cancelar durante una lectura RPC cierra el proceso propio y limpia su cwd', async () => {
  const controller = new AbortController();
  let directory = '';
  const result = await readCodexModels(controller.signal, async (cwd, options) => {
    directory = cwd;
    const timer = setTimeout(() => controller.abort(), 200);
    try {
      return await runCodexProbe(cwd, { ...options,
        detect: async () => ({ executable: process.execPath, launcher: 'fixture', source: 'native', version: '0.166.0', protocolSupported: true, appServerAvailable: true }),
        connect: () => new CodexStdioClient(process.execPath, [fixture, 'timeout'], cwd),
      });
    } finally { clearTimeout(timer); }
  });
  assert.deepEqual(result, catalogFailure('CANCELLED'));
  await assert.rejects(access(directory), { code: 'ENOENT' });
});
