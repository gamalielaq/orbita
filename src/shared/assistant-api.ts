/** Catalog metadata only. This bridge cannot start a conversation or run a tool. */
export interface CodexCatalogModel {
  readonly id: string;
  readonly model: string;
  readonly name: string;
  readonly description: string;
  readonly isDefault: boolean;
}

export type AssistantCatalogError = 'UNAVAILABLE' | 'AUTH_REQUIRED' | 'UNSUPPORTED' | 'FAILED' | 'CANCELLED' | 'BUSY' | 'STALE' | 'UNAUTHORIZED';
export type CodexModelsResult = { readonly ok: true; readonly models: readonly CodexCatalogModel[] }
  | { readonly ok: false; readonly code: AssistantCatalogError; readonly message: string };

export interface DetectedAgent {
  readonly id: string;
  readonly name: string;
  readonly status: 'installed' | 'incompatible' | 'no-adapter' | 'missing';
  readonly version: string;
}
export type DetectedAgentsResult = { readonly ok: true; readonly agents: readonly DetectedAgent[] }
  | { readonly ok: false; readonly message: string };

export function parseDetectedAgentsResult(raw: unknown): DetectedAgentsResult | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const value = raw as Record<string, unknown>;
  if (value['ok'] === false) return typeof value['message'] === 'string' && value['message'].length <= 160
    ? { ok: false, message: value['message'] } : null;
  if (value['ok'] !== true || !Array.isArray(value['agents']) || value['agents'].length > 32) return null;
  const agents: DetectedAgent[] = [];
  const ids = new Set<string>();
  for (const entry of value['agents']) {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return null;
    const item = entry as Record<string, unknown>;
    const id = item['id'], name = item['name'], status = item['status'], version = item['version'];
    if (typeof id !== 'string' || !/^[a-z0-9_-]{1,64}$/.test(id) || ids.has(id) ||
      typeof name !== 'string' || !name || name.length > 80 ||
      !['installed', 'incompatible', 'no-adapter', 'missing'].includes(String(status)) ||
      typeof version !== 'string' || version.length > 80) return null;
    ids.add(id);
    agents.push({ id, name, status: status as DetectedAgent['status'], version });
  }
  return { ok: true, agents };
}

export interface AssistantApi {
  listCodexModels(): Promise<CodexModelsResult>;
  listDetectedAgents(): Promise<DetectedAgentsResult>;
}

export const ASSISTANT_CATALOG_MESSAGES: Readonly<Record<AssistantCatalogError, string>> = {
  UNAVAILABLE: 'Codex no está instalado o no es accesible.',
  AUTH_REQUIRED: 'Codex necesita una sesión iniciada desde su aplicación o CLI.',
  UNSUPPORTED: 'La instalación o configuración de Codex no es compatible con esta consulta.',
  FAILED: 'No se pudieron consultar los modelos de Codex. Vuelve a intentarlo.',
  CANCELLED: 'Se canceló la consulta de modelos de Codex.',
  BUSY: 'Ya hay una consulta de modelos en curso. Espera un momento.',
  STALE: 'La consulta pertenece a un documento anterior.',
  UNAUTHORIZED: 'Consulta de modelos no autorizada.',
};

export function catalogFailure(code: AssistantCatalogError): CodexModelsResult {
  return { ok: false, code, message: ASSISTANT_CATALOG_MESSAGES[code] };
}

/** Validate and project external IPC data. Unknown fields never reach consumers. */
export function parseCodexModelsResult(value: unknown): CodexModelsResult | null {
  const object = (value: unknown): Record<string, unknown> | null => value !== null && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : null;
  const label = (value: unknown, max: number): value is string => typeof value === 'string' && value.length > 0 && value.length <= max && !/[\u0000-\u001f\u007f]/.test(value);
  const result = object(value);
  if (!result) return null;
  if (result['ok'] === false) {
    const code = result['code'];
    return typeof code === 'string' && Object.hasOwn(ASSISTANT_CATALOG_MESSAGES, code) ? catalogFailure(code as AssistantCatalogError) : null;
  }
  if (result['ok'] !== true || !Array.isArray(result['models']) || result['models'].length > 500) return null;
  const models: CodexCatalogModel[] = [];
  const ids = new Set<string>();
  for (const value of result['models']) {
    const model = object(value);
    if (!model || !label(model['id'], 256) || !label(model['model'], 256) || !label(model['name'], 256) ||
        typeof model['description'] !== 'string' || model['description'].length > 4096 || typeof model['isDefault'] !== 'boolean' || ids.has(model['id'])) return null;
    ids.add(model['id']);
    models.push({ id: model['id'], model: model['model'], name: model['name'], description: model['description'], isDefault: model['isDefault'] });
  }
  return { ok: true, models };
}
