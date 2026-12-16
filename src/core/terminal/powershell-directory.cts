import { createHash, randomUUID } from 'node:crypto';
import { mkdtemp, readFile, rename, rm, unlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { localDirectory } from './directory-listing.cjs';
import { TerminalFault } from './windows-shell.cjs';
import { normalizePasteNewlines } from '../../shared/clipboard-text.js';

const echoScript = String.raw`
$global:OrbitaEpoch = ''
$global:OrbitaRefresh = $false
$global:OrbitaFirstPrompt = $true
$global:OrbitaBasePrompt = $function:prompt
try {
  Import-Module PSReadLine -ErrorAction Stop
  if (-not ([Microsoft.PowerShell.PSConsoleReadLine].GetMethods().Name -contains 'InvokePrompt')) { throw 'unsupported' }
  [Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)
  function global:prompt {
    $global:OrbitaEpoch = [guid]::NewGuid().ToString('N')
    $where = Get-Location
    if ($where.Provider.Name -eq 'FileSystem' -and $where.ProviderPath -match '^[A-Za-z]:' -and [IO.Path]::IsPathRooted($where.ProviderPath)) {
      $encoded = [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($where.ProviderPath))
      $esc = [string][char]27
      if ($global:OrbitaFirstPrompt) {
        $global:OrbitaFirstPrompt = $false
        try {
          $ui = $Host.UI.RawUI
          if ($ui.CursorPosition.Y -eq $ui.WindowPosition.Y -and $ui.CursorPosition.X -eq 0 -and $ui.WindowSize.Height -ge 3) {
            [Console]::Write(($esc + '[' + ($ui.WindowSize.Height - 1) + ';1H'))
          }
        } catch {}
      }
      if (-not $global:OrbitaRefresh) { [Console]::Write([char]13); [Console]::Write([char]10) }
      [Console]::Write(([string][char]27 + ']9781;' + $global:OrbitaEpoch + ';' + $encoded + [char]7))
      return ($esc + '[38;2;212;140;70m' + [char]0x276F + $esc + '[39m ')
    }
    [Console]::Write(([string][char]27 + ']9781;unavailable' + [char]7))
    & $global:OrbitaBasePrompt
  }
  $null = Register-EngineEvent -SourceIdentifier PowerShell.OnIdle -SupportEvent -Action {
    $request = [IO.Path]::Combine($global:OrbitaMailbox, 'request.json')
    if (-not [IO.File]::Exists($request)) { return }
    try {
      $data = ConvertFrom-Json -InputObject ([IO.File]::ReadAllText($request, [Text.Encoding]::UTF8)) -ErrorAction Stop
      [IO.File]::Delete($request)
      if ($data.id -notmatch '^[0-9a-f-]{36}$') { return }
      $result = 'busy'
      $line = $null; $cursor = 0
      [Microsoft.PowerShell.PSConsoleReadLine]::GetBufferState([ref]$line, [ref]$cursor)
      if ($null -ne $line -and $global:OrbitaEpoch -eq $data.prompt -and
          [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds() -le $data.expires) {
        if ($data.action -eq 'paste' -and $data.hash -cmatch '^[0-9a-f]{64}$') {
          try {
            # The mailbox contains only a digest, never clipboard contents.
            $paste = (Get-Clipboard -Raw -ErrorAction Stop) -replace '\r\n?', ([string][char]10)
            if ($paste.Length -le 65536) {
              $sha = [Security.Cryptography.SHA256]::Create()
              try { $hash = [BitConverter]::ToString($sha.ComputeHash([Text.Encoding]::UTF8.GetBytes($paste))).Replace('-', '').ToLowerInvariant() }
              finally { $sha.Dispose() }
              if ($hash -ceq $data.hash -and [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds() -le $data.expires) {
                [Microsoft.PowerShell.PSConsoleReadLine]::Insert($paste)
                $result = 'ok'
              }
            }
          } catch {}
        } elseif ($data.action -eq 'directory' -and $line.Length -eq 0) {
          try {
            Set-Location -LiteralPath $data.path -ErrorAction Stop
            $result = 'ok'
            $global:OrbitaRefresh = $true
            try { [Microsoft.PowerShell.PSConsoleReadLine]::InvokePrompt($null, $null) } catch {} finally { $global:OrbitaRefresh = $false }
          } catch { $result = 'directory' }
        }
      }
      [IO.File]::WriteAllText([IO.Path]::Combine($global:OrbitaMailbox, ($data.id + '.result')), $result)
    } catch {}
  }
} catch { $function:prompt = $global:OrbitaBasePrompt }
# Independent of PSReadLine: report shell cwd without querying or interrupting a running CLI.
$global:OrbitaTrackedPrompt = $function:prompt
function global:prompt {
  $where = Get-Location
  if ($where.Provider.Name -eq 'FileSystem' -and $where.ProviderPath -match '^[A-Za-z]:') {
    [Console]::Write(([string][char]27 + ']9;9;' + $where.ProviderPath + [char]7))
  }
  & $global:OrbitaTrackedPrompt
}
`;

export class PowerShellDirectory {
  private pending = false;
  private disposed = false;
  private constructor(private readonly directory: string) {}

  static async create(): Promise<PowerShellDirectory> {
    return new PowerShellDirectory(await mkdtemp(join(tmpdir(), 'orbita-shell-')));
  }

  argsFor(cwd: string): string[] {
    const mailbox = this.directory.replaceAll("'", "''");
    // EncodedCommand startup can reset PowerShell's location despite ConPTY cwd.
    // Literal, validated startup configuration only; never input to an existing shell.
    const initial = cwd.replaceAll("'", "''");
    const script = `try { Set-Location -LiteralPath '${initial}' -ErrorAction Stop } catch { [Console]::Error.WriteLine('El directorio inicial ya no está disponible.'); exit 1 }\n$global:OrbitaMailbox = '${mailbox}'\n${echoScript}`;
    return ['-NoLogo', '-NoProfile', '-NoExit', '-EncodedCommand', Buffer.from(script, 'utf16le').toString('base64')];
  }

  async change(value: string, prompt: string, current: () => boolean): Promise<void> {
    await this.request(async () => ({ action: 'directory', path: await localDirectory(value) }), prompt, current,
      'PowerShell no confirmó un prompt libre. Vuelve al prompt y reintenta.');
  }

  async insertPaste(text: string, prompt: string, current: () => boolean): Promise<void> {
    const hash = createHash('sha256').update(normalizePasteNewlines(text), 'utf8').digest('hex');
    await this.request(async () => ({ action: 'paste', hash }), prompt, current,
      'PowerShell no insertó el texto. Comprueba que el prompt siga activo y que no haya cambiado el portapapeles.');
  }

  private async request(payload: () => Promise<{ action: string; path?: string; hash?: string }>, prompt: string,
    current: () => boolean, message: string): Promise<void> {
    const unavailable = () => new TerminalFault('PROMPT_NOT_READY', message);
    if (this.pending || this.disposed) throw unavailable();
    this.pending = true;
    const id = randomUUID();
    const request = join(this.directory, 'request.json');
    const temporary = join(this.directory, `${id}.tmp`);
    const response = join(this.directory, `${id}.result`);
    try {
      const data = await payload();
      if (this.disposed || !current()) throw unavailable();
      const expires = Date.now() + 1800;
      await writeFile(temporary, JSON.stringify({ id, ...data, prompt, expires }), { flag: 'wx' });
      if (this.disposed || !current()) throw unavailable();
      await rename(temporary, request);
      while (!this.disposed && Date.now() <= expires + 400) {
        const result = await readFile(response, 'utf8').catch(() => '');
        if (result === 'ok') return;
        if (result === 'busy') throw unavailable();
        if (result === 'directory') throw new TerminalFault('INVALID_CWD', 'PowerShell no pudo abrir esa carpeta.');
        await wait(50);
      }
      throw unavailable();
    } finally {
      await Promise.all([temporary, request, response].map(file => unlink(file).catch(() => {})));
      this.pending = false;
    }
  }

  dispose(): void { this.disposed = true; void rm(this.directory, { recursive: true, force: true }).catch(() => {}); }
}
