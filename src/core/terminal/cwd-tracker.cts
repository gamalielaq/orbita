// Shell metadata only, never an authorization token or a command. Bounded across PTY chunks.
export class CwdTracker {
  private pending = '';
  accept(data: string): string | undefined {
    const prefix = '\x1b]9;9;';
    this.pending += data;
    let latest: string | undefined;
    for (;;) {
      const start = this.pending.indexOf(prefix);
      if (start < 0) { this.pending = this.pending.slice(-(prefix.length - 1)); break; }
      this.pending = this.pending.slice(start);
      const end = /\x07|\x1b\\/.exec(this.pending.slice(prefix.length));
      if (!end) { if (this.pending.length > 8192) this.pending = ''; break; }
      const path = this.pending.slice(prefix.length, prefix.length + end.index);
      this.pending = this.pending.slice(prefix.length + end.index + end[0].length);
      if (path.length <= 4096 && /^[A-Za-z]:[\\/][^\u0000-\u001f]*$/.test(path)) latest = path;
    }
    return latest;
  }
}
