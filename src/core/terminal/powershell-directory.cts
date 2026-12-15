import { randomUUID } from 'node:crypto';
import { mkdtemp, readFile, rename, rm, unlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { localDirectory } from './directory-listing.cjs';
import { TerminalFault } from './windows-shell.cjs';

const echoScript = String.raw`
$global:OrbitaEpoch = ''
$global:OrbitaRefresh = $false
$global:OrbitaBasePrompt = $function:prompt
try {
  Import-Module PSReadLine -ErrorAction Stop
  if (-not ([Microsoft.PowerShell.PSConsoleReadLine].GetMethods().Name -contains 'InvokePrompt')) { throw 'unsupported' }
  function global:prompt {
    $p = & $global:OrbitaBasePrompt
    $global:OrbitaEpoch = [guid]::NewGuid().ToString('N')
    $where = Get-Location
    if ($where.Provider.Name -eq 'FileSystem' -and $where.ProviderPath -match '^[A-Za-z]:' -and [IO.Path]::IsPathRooted($where.ProviderPath)) {
      $encoded = [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($where.ProviderPath))
      if (-not $global:OrbitaRefresh) { [Console]::Write([char]13); [Console]::Write([char]10) }
      [Console]::Write(([string][char]27 + ']9781;' + $global:OrbitaEpoch + ';' + $encoded + [char]7))
    } else { [Console]::Write(([string][char]27 + ']9781;unavailable' + [char]7)) }
    $p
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
      if ($null -ne $line -and $line.Length -eq 0 -and $global:OrbitaEpoch -eq $data.prompt -and
          [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds() -le $data.expires) {
        try {
          Set-Location -LiteralPath $data.path -ErrorAction Stop
          $result = 'ok'
          $global:OrbitaRefresh = $true
          try { [Microsoft.PowerShell.PSConsoleReadLine]::InvokePrompt($null, $null) } catch {} finally { $global:OrbitaRefresh = $false }
        } catch { $result = 'directory' }
      }
      [IO.File]::WriteAllText([IO.Path]::Combine($global:OrbitaMailbox, ($data.id + '.result')), $result)
    } catch {}
  }
} catch { $function:prompt = $global:OrbitaBasePrompt }
`;

export class PowerShellDirectory {
  private pending = false;
  private disposed = false;
  private constructor(private readonly directory: string) {}

  static async create(): Promise<PowerShellDirectory> {
    return new PowerShellDirectory(await mkdtemp(join(tmpdir(), 'orbita-shell-')));
  }

  get args(): string[] {
    const mailbox = this.directory.replaceAll("'", "''");
    const script = `$global:OrbitaMailbox = '${mailbox}'\n${echoScript}`;
    return ['-NoLogo', '-NoProfile', '-NoExit', '-EncodedCommand', Buffer.from(script, 'utf16le').toString('base64')];
  }

  async change(value: string, prompt: string, current: () => boolean): Promise<void> {
    const unavailable = () => new TerminalFault('PROMPT_NOT_READY', 'PowerShell no confirmó un prompt libre. Vuelve al prompt y reintenta.');
    if (this.pending || this.disposed) throw unavailable();
    this.pending = true;
    const id = randomUUID();
    const request = join(this.directory, 'request.json');
    const temporary = join(this.directory, `${id}.tmp`);
    const response = join(this.directory, `${id}.result`);
    try {
      const destination = await localDirectory(value);
      if (this.disposed || !current()) throw unavailable();
      const expires = Date.now() + 1800;
      await writeFile(temporary, JSON.stringify({ id, path: destination, prompt, expires }), { flag: 'wx' });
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
