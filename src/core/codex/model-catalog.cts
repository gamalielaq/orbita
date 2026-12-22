import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { catalogFailure, parseCodexModelsResult, type AssistantCatalogError, type CodexModelsResult } from '../../shared/assistant-api.js';
import { runCodexProbe } from './probe.cjs';

/** Reuse the validated read-only path; never request a thread or a model turn. */
export async function readCodexModels(signal: AbortSignal, query: typeof runCodexProbe = runCodexProbe): Promise<CodexModelsResult> {
  if (signal.aborted) return catalogFailure('CANCELLED');
  const cwd = await mkdtemp(join(tmpdir(), 'orbita-codex-catalog-'));
  let canRemove = true;
  try {
    const result = await query(cwd, { signal, checkOnly: true });
    canRemove = result.exit?.closed !== false && result.mcpIsolation.preflightExit?.closed !== false;
    if (signal.aborted) return catalogFailure('CANCELLED');
    if (result.status === 'unavailable') return catalogFailure('UNAVAILABLE');
    if (result.status === 'authentication-required') return catalogFailure('AUTH_REQUIRED');
    if ((result.status === 'checked' || result.failure?.code === 'NO_MODELS') && result.localPolicyConfirmed &&
        result.exit?.closed && result.exit.code === 0 && !result.exit.forced && !result.threadCreated) {
      return parseCodexModelsResult({ ok: true, models: result.models.map(model => ({ id: model.id, model: model.model,
        name: model.displayName, description: model.description, isDefault: model.isDefault })) }) ?? catalogFailure('FAILED');
    }
    const errors: Readonly<Record<string, AssistantCatalogError>> = {
      INACCESSIBLE: 'UNAVAILABLE', APP_SERVER_UNAVAILABLE: 'UNSUPPORTED', UNSUPPORTED_VERSION: 'UNSUPPORTED',
      UNSUPPORTED_PLATFORM: 'UNSUPPORTED', UNSAFE_LOCAL_CONFIGURATION: 'UNSUPPORTED', UNSUPPORTED_MCP_CONFIGURATION: 'UNSUPPORTED', CANCELLED: 'CANCELLED',
    };
    return catalogFailure(errors[result.failure?.code ?? ''] ?? 'FAILED');
  } catch { return catalogFailure(signal.aborted ? 'CANCELLED' : 'FAILED'); }
  finally { if (canRemove) await rm(cwd, { recursive: true, force: true }).catch(() => {}); }
}
