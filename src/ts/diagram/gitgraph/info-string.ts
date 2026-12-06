/* ==========================================================================
   Git コマンド列コードブロックの info string パーサー（#562）
   例: ```sh git-graph / ```bash git-graph main=master
   他ツールでは通常のシェルコードブロックとして表示される互換性を保つ。
   ========================================================================== */

const SHELL_LANGS = new Set(['sh', 'bash', 'zsh', 'shell', 'console']);

export interface GitCommandInfoString {
  lang: string;
  mainBranchName?: string;
}

export function parseGitCommandInfoString(
  rawLang: string | undefined | null
): GitCommandInfoString | null {
  const trimmed = String(rawLang || '').trim();
  if (!trimmed) return null;

  const firstSpace = trimmed.search(/\s/);
  if (firstSpace === -1) return null;

  const langToken = trimmed.slice(0, firstSpace).toLowerCase();
  if (!SHELL_LANGS.has(langToken)) return null;

  const rest = trimmed.slice(firstSpace).trim();
  if (!rest) return null;

  // 独立したトークンとして `git-graph` が含まれるか判定
  if (!/(?:^|\s)git-graph(?:\s|$)/i.test(rest)) {
    return null;
  }

  let mainBranchName: string | undefined;
  const quoted = /(?:^|\s)main="([^"]+)"/i.exec(rest) || /(?:^|\s)main='([^']+)'/i.exec(rest);
  if (quoted && quoted[1].trim()) {
    mainBranchName = quoted[1].trim();
  } else {
    const bare = /(?:^|\s)main=([^\s"']+)/i.exec(rest);
    if (bare && bare[1].trim()) {
      mainBranchName = bare[1].trim();
    }
  }

  return { lang: langToken, mainBranchName };
}
