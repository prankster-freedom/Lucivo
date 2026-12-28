// GitHub 差分 URL 解析・純 TS SHA-256 照合・API クライアント（FR-DIFF-006, ARC-DIFF-005, NFR-001, NFR-008）。
// 外部依存ゼロ。file:// 環境でも crypto.subtle を使わず純粋 TS の SHA-256 で #diff-<sha256> を解決する。
import { makeGitHubRawUrl } from './url-loader';

const FETCH_TIMEOUT_MS = 10000;
const MARKDOWN_FILE_PATTERN = /\.(?:md|markdown|txt)$/i;

const SHA256_K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
]);

function rotr(value: number, bits: number): number {
  return (value >>> bits) | (value << (32 - bits));
}

/**
 * FIPS 180-4 準拠の純粋 TS SHA-256（UTF-8 入力 → 小文字 64 桁 hex）。
 */
export function sha256HexUtf8(input: string): string {
  const bytes = new TextEncoder().encode(input);
  const bitLen = bytes.length * 8;
  const totalLen = Math.ceil((bytes.length + 9) / 64) * 64;
  const padded = new Uint8Array(totalLen);
  padded.set(bytes);
  padded[bytes.length] = 0x80;
  const view = new DataView(padded.buffer);
  const bitLenHi = Math.floor(bitLen / 0x100000000);
  const bitLenLo = bitLen >>> 0;
  view.setUint32(totalLen - 8, bitLenHi, false);
  view.setUint32(totalLen - 4, bitLenLo, false);

  let h0 = 0x6a09e667;
  let h1 = 0xbb67ae85;
  let h2 = 0x3c6ef372;
  let h3 = 0xa54ff53a;
  let h4 = 0x510e527f;
  let h5 = 0x9b05688c;
  let h6 = 0x1f83d9ab;
  let h7 = 0x5be0cd19;
  const w = new Uint32Array(64);

  for (let offset = 0; offset < totalLen; offset += 64) {
    for (let i = 0; i < 16; i++) {
      w[i] = view.getUint32(offset + i * 4, false);
    }
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }

    let a = h0;
    let b = h1;
    let c = h2;
    let d = h3;
    let e = h4;
    let f = h5;
    let g = h6;
    let h = h7;

    for (let i = 0; i < 64; i++) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + SHA256_K[i] + w[i]) >>> 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;

      h = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }

    h0 = (h0 + a) >>> 0;
    h1 = (h1 + b) >>> 0;
    h2 = (h2 + c) >>> 0;
    h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0;
    h5 = (h5 + f) >>> 0;
    h6 = (h6 + g) >>> 0;
    h7 = (h7 + h) >>> 0;
  }

  return [h0, h1, h2, h3, h4, h5, h6, h7]
    .map(n => n.toString(16).padStart(8, '0'))
    .join('');
}

export type GitHubDiffUrlSpec =
  | { kind: 'commit'; owner: string; repo: string; sha: string; diffHash: string | null; originalUrl: string }
  | { kind: 'compare'; owner: string; repo: string; base: string; head: string; diffHash: string | null; originalUrl: string }
  | { kind: 'pr'; owner: string; repo: string; pullNumber: number; commitSha: string | null; diffHash: string | null; originalUrl: string };

export interface GitHubDiffFile {
  filename: string;
  previousFilename?: string;
  status: 'added' | 'modified' | 'removed' | 'renamed';
  additions: number;
  deletions: number;
}

export interface GitHubDiffMetadata {
  spec: GitHubDiffUrlSpec;
  owner: string;
  repo: string;
  baseSha: string | null;
  headSha: string;
  title: string;
  files: GitHubDiffFile[];
  markdownFiles: GitHubDiffFile[];
  targetFile: GitHubDiffFile | null;
  targetNonMarkdownPath: string | null;
}

function decodeSegment(seg: string): string {
  try {
    return decodeURIComponent(seg);
  } catch (_) {
    return seg;
  }
}

function extractDiffHash(hash: string): string | null {
  if (!hash) return null;
  const match = /^#?diff-([0-9a-f]{64})(?:[LR]\d+(?:-[LR]?\d+)?)?$/i.exec(hash.trim());
  return match ? match[1].toLowerCase() : null;
}

/**
 * GitHub の差分画面 URL（/commit, /compare, /pull/<n>/files, /pull/<n>/commits/<sha>）を解析する。
 */
export function parseGitHubDiffUrl(url: URL): GitHubDiffUrlSpec | null {
  if (url.hostname !== 'github.com') return null;
  const segments = url.pathname.split('/').filter(Boolean);
  if (segments.length < 4) return null;

  const owner = decodeSegment(segments[0]);
  const repo = decodeSegment(segments[1]);
  const kind = segments[2];
  const diffHash = extractDiffHash(url.hash);
  const originalUrl = url.toString();

  if (kind === 'commit' && segments.length >= 4) {
    const sha = decodeSegment(segments[3]);
    if (!sha) return null;
    return { kind: 'commit', owner, repo, sha, diffHash, originalUrl };
  }

  if (kind === 'compare' && segments.length >= 4) {
    const rangeStr = segments.slice(3).map(decodeSegment).join('/');
    const sepIdx = rangeStr.indexOf('...');
    if (sepIdx > 0) {
      const base = rangeStr.slice(0, sepIdx);
      const head = rangeStr.slice(sepIdx + 3);
      if (base && head) return { kind: 'compare', owner, repo, base, head, diffHash, originalUrl };
    }
    const twoDotIdx = rangeStr.indexOf('..');
    if (twoDotIdx > 0) {
      const base = rangeStr.slice(0, twoDotIdx);
      const head = rangeStr.slice(twoDotIdx + 2);
      if (base && head) return { kind: 'compare', owner, repo, base, head, diffHash, originalUrl };
    }
    return null;
  }

  if (kind === 'pull' && segments.length >= 4) {
    const pullNumber = Number(segments[3]);
    if (!Number.isInteger(pullNumber) || pullNumber <= 0) return null;
    if (segments.length === 4 || segments[4] === 'files' || segments[4] === 'changes') {
      return { kind: 'pr', owner, repo, pullNumber, commitSha: null, diffHash, originalUrl };
    }
    if (segments[4] === 'commits' && segments.length >= 6) {
      const commitSha = decodeSegment(segments[5]);
      if (commitSha) {
        return { kind: 'pr', owner, repo, pullNumber, commitSha, diffHash, originalUrl };
      }
    }
  }

  return null;
}

/**
 * `#diff-<sha256>` ハッシュに一致するファイル（現パスまたはリネーム前パス）を検索する。
 */
export function matchDiffHashToFile<T extends { filename: string; previousFilename?: string }>(
  files: readonly T[],
  diffHash: string | null
): T | null {
  if (!diffHash) return null;
  const target = diffHash.toLowerCase();
  for (const file of files) {
    if (sha256HexUtf8(file.filename) === target) return file;
    if (file.previousFilename && sha256HexUtf8(file.previousFilename) === target) return file;
  }
  return null;
}

function normalizeGitHubFileStatus(raw: unknown): GitHubDiffFile['status'] {
  if (raw === 'added' || raw === 'removed' || raw === 'renamed') return raw;
  return 'modified';
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function mapGitHubFiles(rawFiles: unknown): GitHubDiffFile[] {
  if (!Array.isArray(rawFiles)) return [];
  const out: GitHubDiffFile[] = [];
  for (const item of rawFiles) {
    if (!item || typeof item !== 'object' || typeof (item as { filename?: unknown }).filename !== 'string') continue;
    const obj = item as Record<string, unknown>;
    out.push({
      filename: String(obj.filename),
      ...(typeof obj.previous_filename === 'string' && obj.previous_filename
        ? { previousFilename: obj.previous_filename }
        : {}),
      status: normalizeGitHubFileStatus(obj.status),
      additions: Number(obj.additions) || 0,
      deletions: Number(obj.deletions) || 0
    });
  }
  return out;
}

async function fetchJsonWithTimeout(
  url: string,
  fetchImpl: typeof fetch,
  timeoutMs: number
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
): Promise<any> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetchImpl(url, {
      headers: { Accept: 'application/vnd.github+json' },
      cache: 'no-store',
      signal: controller.signal
    });
    if (res.status === 403 || res.status === 429) {
      throw new Error('GITHUB_RATE_LIMIT');
    }
    if (res.status === 404) {
      throw new Error('GITHUB_NOT_FOUND');
    }
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

function finalizeMetadata(
  spec: GitHubDiffUrlSpec,
  baseSha: string | null,
  headSha: string,
  title: string,
  files: GitHubDiffFile[]
): GitHubDiffMetadata {
  const markdownFiles = files.filter(f => MARKDOWN_FILE_PATTERN.test(f.filename));
  const matched = matchDiffHashToFile(files, spec.diffHash);
  let targetFile: GitHubDiffFile | null = null;
  let targetNonMarkdownPath: string | null = null;

  if (matched) {
    if (MARKDOWN_FILE_PATTERN.test(matched.filename)) {
      targetFile = matched;
    } else {
      targetNonMarkdownPath = matched.filename;
      targetFile = markdownFiles[0] ?? null;
    }
  } else {
    targetFile = markdownFiles[0] ?? null;
  }

  return {
    spec,
    owner: spec.owner,
    repo: spec.repo,
    baseSha,
    headSha,
    title,
    files,
    markdownFiles,
    targetFile,
    targetNonMarkdownPath
  };
}

/**
 * GitHub REST API から差分メタデータ（ベース SHA・ヘッド SHA・変更ファイル一覧）を取得する。
 */
export async function fetchGitHubDiffMetadata(
  spec: GitHubDiffUrlSpec,
  fetchImpl: typeof fetch = fetch,
  timeoutMs = FETCH_TIMEOUT_MS
): Promise<GitHubDiffMetadata> {
  const repoBase = `https://api.github.com/repos/${encodeURIComponent(spec.owner)}/${encodeURIComponent(spec.repo)}`;

  if (spec.kind === 'commit' || (spec.kind === 'pr' && spec.commitSha)) {
    const sha = spec.kind === 'commit' ? spec.sha : spec.commitSha!;
    const data = await fetchJsonWithTimeout(`${repoBase}/commits/${encodeURIComponent(sha)}`, fetchImpl, timeoutMs);
    const parentSha = Array.isArray(data.parents) && data.parents.length > 0 && typeof data.parents[0]?.sha === 'string'
      ? data.parents[0].sha
      : null;
    const headSha = typeof data.sha === 'string' && data.sha ? data.sha : sha;
    const firstLine = typeof data.commit?.message === 'string'
      ? data.commit.message.split('\n')[0].trim()
      : '';
    const title = firstLine || headSha.slice(0, 7);
    return finalizeMetadata(spec, parentSha, headSha, title, mapGitHubFiles(data.files));
  }

  if (spec.kind === 'compare') {
    const encBase = spec.base.split('/').map(encodeURIComponent).join('/');
    const encHead = spec.head.split('/').map(encodeURIComponent).join('/');
    const data = await fetchJsonWithTimeout(`${repoBase}/compare/${encBase}...${encHead}`, fetchImpl, timeoutMs);
    const baseSha = typeof data.merge_base_commit?.sha === 'string'
      ? data.merge_base_commit.sha
      : (typeof data.base_commit?.sha === 'string' ? data.base_commit.sha : spec.base);
    const commits = Array.isArray(data.commits) ? data.commits : [];
    const lastCommitSha = commits.length > 0 && typeof commits[commits.length - 1]?.sha === 'string'
      ? commits[commits.length - 1].sha
      : spec.head;
    const title = `${spec.base}...${spec.head}`;
    return finalizeMetadata(spec, baseSha, lastCommitSha, title, mapGitHubFiles(data.files));
  }

  // PR /files
  const [prData, filesData] = await Promise.all([
    fetchJsonWithTimeout(`${repoBase}/pulls/${spec.pullNumber}`, fetchImpl, timeoutMs),
    fetchJsonWithTimeout(`${repoBase}/pulls/${spec.pullNumber}/files?per_page=100`, fetchImpl, timeoutMs)
  ]);
  const baseSha = typeof prData.base?.sha === 'string' ? prData.base.sha : null;
  const headSha = typeof prData.head?.sha === 'string' ? prData.head.sha : '';
  const prTitle = typeof prData.title === 'string' ? prData.title.trim() : '';
  const title = prTitle ? `#${spec.pullNumber}: ${prTitle}` : `#${spec.pullNumber}`;
  return finalizeMetadata(spec, baseSha, headSha, title, mapGitHubFiles(filesData));
}

async function fetchRawBuffer(
  url: string,
  fetchImpl: typeof fetch,
  timeoutMs: number
): Promise<ArrayBuffer | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetchImpl(url, {
      cache: 'no-store',
      credentials: 'omit',
      signal: controller.signal
    });
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.arrayBuffer();
  } finally {
    clearTimeout(timer);
  }
}

/**
 * 対象ファイルの変更前・変更後バイト列を raw.githubusercontent.com から取得する。
 */
export async function fetchGitHubDiffFilePair(
  meta: GitHubDiffMetadata,
  file: GitHubDiffFile,
  fetchImpl: typeof fetch = fetch,
  timeoutMs = FETCH_TIMEOUT_MS
): Promise<{
  leftBuffer: ArrayBuffer | null;
  rightBuffer: ArrayBuffer | null;
  leftUrl: string | null;
  rightUrl: string | null;
}> {
  const leftPath = file.status === 'renamed' && file.previousFilename ? file.previousFilename : file.filename;
  const leftUrl = file.status !== 'added' && meta.baseSha
    ? makeGitHubRawUrl(meta.owner, meta.repo, meta.baseSha, leftPath)
    : null;
  const rightUrl = file.status !== 'removed' && meta.headSha
    ? makeGitHubRawUrl(meta.owner, meta.repo, meta.headSha, file.filename)
    : null;

  const [leftBuffer, rightBuffer] = await Promise.all([
    leftUrl ? fetchRawBuffer(leftUrl, fetchImpl, timeoutMs) : Promise.resolve(null),
    rightUrl ? fetchRawBuffer(rightUrl, fetchImpl, timeoutMs) : Promise.resolve(null)
  ]);

  return { leftBuffer, rightBuffer, leftUrl, rightUrl };
}
