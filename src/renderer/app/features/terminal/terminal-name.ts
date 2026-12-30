export function terminalDirectoryName(cwd: string): string {
  const normalized = cwd.replaceAll('/', '\\');
  const driveRoot = /^([A-Za-z]:)\\+$/.exec(normalized);
  if (driveRoot) return `${driveRoot[1]}\\`;
  const path = normalized.replace(/\\+$/, '');
  return path.slice(path.lastIndexOf('\\') + 1) || normalized;
}
