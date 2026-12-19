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
