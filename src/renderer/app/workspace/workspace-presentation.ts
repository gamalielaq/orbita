import type { Project, ProjectBinding } from '../../../shared/project-api';
import type { WorkspaceEntry } from '../../../shared/workspace-api';

/** Presentation shared by the workspace selector and its administrator. */
export function workspaceLastOpenedLabel(opened: number | null | undefined, now = Date.now()): string {
  if (opened === undefined || opened === null) return '';
  const minutes = Math.max(0, Math.floor((now - opened) / 60000));
  if (minutes < 1) return 'ahora';
  if (minutes < 60) return `hace ${minutes}m`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `hace ${hours}h`;
  const days = Math.floor(hours / 24);
  if (days === 1) return 'ayer';
  return days < 7 ? `${days}d` : `${Math.floor(days / 7)}sem`;
}

export function workspaceDirectory(entry: WorkspaceEntry, projects: readonly Project[]): string | null {
  return entry.layout.defaultTerminal.cwd ?? projects.find(project => project.id === entry.projectId)?.directory ?? null;
}

export function workspaceProjectCount(entry: WorkspaceEntry, projects: readonly Project[], bindings: readonly ProjectBinding[]): number {
  const known = new Set(projects.map(project => project.id));
  const ids = bindings.filter(binding => binding.workspaceId === entry.layout.id).map(binding => binding.projectId);
  if (entry.projectId) ids.push(entry.projectId);
  return new Set(ids.filter(id => known.has(id))).size;
}
