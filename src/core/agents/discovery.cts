import { realpath, stat } from 'node:fs/promises';
import { basename, delimiter, join } from 'node:path';
import type { DetectedAgent } from '../../shared/assistant-api.js';
import { detectCodex } from '../codex/installation.cjs';
import { detectOpenCode, supportsOpenCode } from './opencode.cjs';

const labels = { codex: 'Codex', opencode: 'OpenCode', pi: 'Pi', claude: 'Claude Code', gemini: 'Gemini CLI' } as const;
const local = (path: string) => /^[a-z]:[\\/][^:\x00-\x1f\x7f]*$/i.test(path) && path.length <= 4096;

async function installed(name: string): Promise<boolean> {
  const path = process.env.PATH ?? '';
  const directories = new Set(path.split(delimiter).map((entry) => entry.trim().replace(/^"(.*)"$/, '$1')).filter(local));
  if (process.env.APPDATA && local(process.env.APPDATA)) directories.add(join(process.env.APPDATA, 'npm'));
  for (const directory of [...directories].slice(0, 128)) {
    for (const extension of ['exe', 'cmd', 'ps1']) {
      try {
        const file = await realpath(join(directory, `${name}.${extension}`));
        if (local(file) && basename(file).toLowerCase() === `${name}.${extension}` && (await stat(file)).isFile())
          return true;
      } catch { /* Try the next candidate. */ }
    }
  }
  return false;
}

export async function discoverChatAgents(cwd: string): Promise<DetectedAgent[]> {
  const [codex, opencode, pi, claude, gemini] = await Promise.all([
    detectCodex(cwd).catch(() => null),
    detectOpenCode(cwd).catch(() => null),
    installed('pi'),
    installed('claude'),
    installed('gemini'),
  ]);
  return [
    { id: 'codex', name: labels.codex, status: codex ? codex.protocolSupported && codex.appServerAvailable ? 'installed' : 'incompatible' : 'missing', version: codex?.version ?? '' },
    { id: 'opencode', name: labels.opencode, status: opencode ? supportsOpenCode(opencode.version) ? 'installed' : 'incompatible' : 'missing', version: opencode?.version ?? '' },
    { id: 'pi', name: labels.pi, status: pi ? 'no-adapter' : 'missing', version: '' },
    { id: 'claude', name: labels.claude, status: claude ? 'no-adapter' : 'missing', version: '' },
    { id: 'gemini', name: labels.gemini, status: gemini ? 'no-adapter' : 'missing', version: '' },
  ];
}
