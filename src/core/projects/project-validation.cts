import type { ProjectCatalog, ProjectErrorCode } from '../../shared/project-api.js';

export class ProjectFault extends Error {
  constructor(readonly code: ProjectErrorCode, message: string) { super(message); }
}
export const invalid = (): never => { throw new ProjectFault('INVALID_ARGUMENT', 'Datos de proyecto no válidos.'); };
export function fields(input: unknown, keys: readonly string[]): Record<string, unknown> {
  if (!input || typeof input !== 'object' || Array.isArray(input) || Object.keys(input).length !== keys.length || keys.some(key => !Object.hasOwn(input, key))) return invalid();
  return input as Record<string, unknown>;
}
export function text(input: unknown, max: number): string {
  if (typeof input !== 'string' || !input.trim() || input.length > max || /[\u0000-\u001f\u007f]/.test(input)) return invalid();
  return input;
}
export function projectId(input: unknown): string {
  const id = text(input, 36);
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(id)) return invalid();
  return id;
}
export function frameId(input: unknown): string {
  const id = text(input, 64);
  if (!/^[a-zA-Z0-9_-]+$/.test(id)) return invalid();
  return id;
}
export function revision(input: unknown): number {
  if (typeof input !== 'number' || !Number.isSafeInteger(input) || input < 0 || input >= Number.MAX_SAFE_INTEGER) return invalid();
  return input;
}
export function directoryText(input: unknown): string {
  const directory = text(input, 4096);
  if (!/^[a-z]:[\\/][^:]*$/i.test(directory) || directory.split(/[\\/]/).some(part => part === '..' || part === '.')) return invalid();
  return directory;
}
export function validateCatalog(input: unknown): ProjectCatalog {
  const data = fields(input, ['schemaVersion', 'revision', 'projects', 'activeProjectId', 'bindings']);
  if (data.schemaVersion !== 1 || !Array.isArray(data.projects) || data.projects.length > 128 || !Array.isArray(data.bindings) || data.bindings.length > 64) return invalid();
  const projects = data.projects.map((item: unknown) => {
    const hasIdentity = !!item && typeof item === 'object' && Object.hasOwn(item, 'directoryIdentity');
    const entry = fields(item, hasIdentity ? ['id', 'name', 'directory', 'directoryIdentity'] : ['id', 'name', 'directory']);
    const identity = entry.directoryIdentity ?? null;
    if (identity !== null && (typeof identity !== 'string' || identity.length > 100 || !/^[0-9]+:[0-9]+$/.test(identity))) return invalid();
    return { id: projectId(entry.id), name: text(entry.name, 120).trim(), directory: directoryText(entry.directory), directoryIdentity: identity };
  });
  const ids = new Set(projects.map(project => project.id));
  const activeProjectId = data.activeProjectId === null ? null : projectId(data.activeProjectId);
  if (ids.size !== projects.length || activeProjectId !== null && !ids.has(activeProjectId)) return invalid();
  const bindings = data.bindings.map((item: unknown) => {
    const entry = fields(item, ['workspaceId', 'windowId', 'projectId']);
    const binding = { workspaceId: text(entry.workspaceId, 64), windowId: frameId(entry.windowId), projectId: projectId(entry.projectId) };
    if (!ids.has(binding.projectId)) return invalid();
    return binding;
  });
  if (new Set(bindings.map(binding => JSON.stringify([binding.workspaceId, binding.windowId]))).size !== bindings.length) return invalid();
  return { schemaVersion: 1, revision: revision(data.revision), projects, activeProjectId, bindings };
}
export const emptyCatalog = (): ProjectCatalog => ({ schemaVersion: 1, revision: 0, projects: [], activeProjectId: null, bindings: [] });
