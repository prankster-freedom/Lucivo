// 描画パイプラインの純粋計画・差分計算・ハッシュ生成・優先度判定モジュール（#235, #251, #291, #329）
// DOM やブラウザグローバルに一切依存せず、ブロック/スラブ分割計画・prefix/suffix 差分・キャッシュキー計算を純粋関数として提供する。
import { fnv1aHash } from '../utils/hash';

export const VOID_HTML_TAGS: ReadonlySet<string> = new Set([
  'area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'param', 'source', 'track', 'wbr'
]);

export interface StdBlockGroup {
  stableKey: string;
  matchKey: string;
  tokens: any[];
  headingLines: number[];
  isFrontMatter?: boolean;
  html?: string;
}

export interface StdBlockEntry {
  key: string;
  nodes: ChildNode[];
  headingLines: number[];
  headingEls: HTMLElement[];
}

export interface VisSlabGroup {
  stableKey: string;
  matchKey: string;
  tokens: any[];
  headingLines: number[];
  stageNo: number | null;
  frontMatterHtml: string;
  stripFirstH1: boolean;
}

export interface VisSlabEntry {
  key: string;
  el: HTMLElement | null;
  headingLines: number[];
  headingEls: HTMLElement[];
}

export interface AgendaItem {
  target: string;
  no: string | null;
  title: string;
}

export interface VisSlabPlan {
  groups: VisSlabGroup[];
  h1Title: string;
  agenda: AgendaItem[];
}

export interface DiffRange {
  prefix: number;
  suffix: number;
  removedStart: number;
  removedEnd: number;
  addedStart: number;
  addedEnd: number;
}

export interface DiagramVisualEnv {
  appearance: string;
  palette: string;
  tone: string;
  infographicStyle: string;
  isVisualMode: boolean;
}

export interface StdEnvKeyParams {
  appearance: string;
  palette: string;
  tone: string;
  infographicStyle: string;
  openedFolderName?: string | null;
  currentFolderPath?: string | null;
  currentRemoteFetchUrl?: string | null;
}

export interface VisEnvKeyParams extends StdEnvKeyParams {
  ambientEffectsEnabled: boolean;
  showFrontMatter: boolean;
  currentFileName: string;
  lang: string;
}

// 生の HTML トークン内の開きタグと閉じタグの差分を数える（<details> 等の複数トークン跨ぎを検出するため）
export function htmlTagBalance(html: string): number {
  let cleaned = html;
  let prev: string;
  do {
    prev = cleaned;
    cleaned = cleaned.replace(/<!--[\s\S]*?--!?>/g, '');
  } while (cleaned !== prev);
  let delta = 0;
  const tagRe = /<(\/?)([a-zA-Z][a-zA-Z0-9-]*)(\s[^<>]*?)?(\/?)>/g;
  let m: RegExpExecArray | null;
  while ((m = tagRe.exec(cleaned)) !== null) {
    const isClose = m[1] === '/';
    const tag = m[2].toLowerCase();
    const isSelfClosing = m[4] === '/';
    if (isSelfClosing || VOID_HTML_TAGS.has(tag)) continue;
    delta += isClose ? -1 : 1;
  }
  return delta;
}

// 脚注参照（footnoteRef）を含むトークンの場合、割り当てられた番号（num:occ:seg）を差分キーに含める（#329）
export function tokenFootnoteSig(token: any): string {
  if (!token || typeof token.raw !== 'string' || !token.raw.includes('[^')) return '';
  const parts: string[] = [];
  const walk = (list: any[]) => {
    for (const t of list || []) {
      if (!t) continue;
      if (t.type === 'footnoteRef') parts.push(`${t.id}:${t.num || 0}:${t.occ || 0}:${t.seg || 0}`);
      if (t.tokens) walk(t.tokens);
      if (t.items) walk(t.items);
      if (t.header) t.header.forEach((c: any) => c.tokens && walk(c.tokens));
      if (t.rows) t.rows.forEach((r: any[]) => r.forEach((c: any) => c.tokens && walk(c.tokens)));
    }
  };
  walk([token]);
  return parts.length ? `\0fn:${parts.join(',')}` : '';
}

// 表示状態（外観・パレット・トーン・スタイル）は文書モデルから分離し、描画側でハッシュを組み合わせる（#291）
export function buildMermaidSlotHash(
  code: string,
  layoutPath: string | undefined,
  diagramId: string | undefined,
  folderCtx: string,
  curve: string | null | undefined,
  env: DiagramVisualEnv
): string {
  return fnv1aHash(
    code
      + (layoutPath || '')
      + (diagramId || '')
      + folderCtx
      + env.appearance
      + env.palette
      + env.tone
      + (curve || '')
      + env.infographicStyle
      + (env.isVisualMode ? 'vis' : 'std')
  );
}

export function buildStructurizrSlotHash(
  code: string,
  initialViewKey: string | undefined,
  layoutPath: string | undefined,
  folderCtx: string,
  env: DiagramVisualEnv
): string {
  return fnv1aHash(
    `${code}\0${initialViewKey || ''}\0${layoutPath || ''}\0${folderCtx}\0${env.appearance}\0${env.palette}\0${env.tone}\0${env.infographicStyle}\0${env.isVisualMode ? 'vis' : 'std'}`
  );
}

export function buildPlantUmlSlotHash(
  plantUmlKind: string | undefined,
  code: string,
  layoutPath: string | undefined,
  diagramId: string | undefined,
  env: DiagramVisualEnv
): string {
  return fnv1aHash(
    `${plantUmlKind || 'usecase'}\0${code}\0${layoutPath || ''}\0${diagramId || ''}\0${env.appearance}\0${env.palette}\0${env.tone}\0${env.infographicStyle}\0${env.isVisualMode ? 'vis' : 'std'}`
  );
}

export function buildGitGraphSlotHash(
  gitGraphMode: string,
  gitGraphMainBranch: string | undefined,
  code: string,
  optsSig: string,
  env: DiagramVisualEnv
): string {
  return fnv1aHash(
    `gg\0${gitGraphMode}\0${gitGraphMainBranch || ''}\0${code}\0${optsSig}\0${env.appearance}\0${env.palette}\0${env.tone}\0${env.infographicStyle}\0${env.isVisualMode ? 'vis' : 'std'}`
  );
}

export function buildStdEnvKey(p: StdEnvKeyParams): string {
  const folderSig = p.openedFolderName ? `f:${p.openedFolderName}:${p.currentFolderPath ?? ''}` : '';
  return `${p.appearance}|${p.palette}|${p.tone}|${p.infographicStyle}|${folderSig}|${p.currentRemoteFetchUrl ?? ''}`;
}

export function buildVisEnvKey(p: VisEnvKeyParams): string {
  const folderSig = p.openedFolderName ? `f:${p.openedFolderName}:${p.currentFolderPath ?? ''}` : '';
  return `${p.appearance}|${p.palette}|${p.tone}|${p.infographicStyle}|${p.ambientEffectsEnabled ? 1 : 0}|${p.showFrontMatter ? 1 : 0}|${folderSig}|${p.currentRemoteFetchUrl ?? ''}|${p.currentFileName}|${p.lang}`;
}

export function buildHeroStructKey(
  h1Title: string,
  yaml: string | null,
  agenda: readonly AgendaItem[],
  mermaidCount: number
): string {
  return `${h1Title}\0${yaml || ''}\0${agenda.map(a => a.no ?? '').join(',')}\0${mermaidCount}`;
}

// 前回キャッシュ列と次回グループ列の先頭・末尾一致範囲（prefix / suffix）を算出する
export function computePrefixSuffixDiff(
  prev: ReadonlyArray<{ key: string }>,
  next: ReadonlyArray<{ matchKey: string }>
): DiffRange {
  let prefix = 0;
  const minLen = Math.min(prev.length, next.length);
  while (prefix < minLen && prev[prefix].key === next[prefix].matchKey) prefix++;
  let suffix = 0;
  while (
    suffix < minLen - prefix
    && prev[prev.length - 1 - suffix].key === next[next.length - 1 - suffix].matchKey
  ) {
    suffix++;
  }
  return {
    prefix,
    suffix,
    removedStart: prefix,
    removedEnd: prev.length - suffix,
    addedStart: prefix,
    addedEnd: next.length - suffix
  };
}

// 最上位トークン列を独立に差し替え可能なブロック単位へまとめる（<details> 等で HTML タグが複数トークンにまたがる場合は 1 グループに統合）
export function buildStdBlockGroups(
  tokensToKeep: any[],
  frontMatterHtml: string,
  generation: number,
  hasSvgCache: (cacheKey: string) => boolean
): StdBlockGroup[] | null {
  const groups: StdBlockGroup[] = [];
  if (frontMatterHtml) {
    const fk = `fm:${frontMatterHtml}`;
    groups.push({ stableKey: fk, matchKey: fk, tokens: [], headingLines: [], isFrontMatter: true, html: frontMatterHtml });
  }
  let buf: any[] = [];
  let stableParts: string[] = [];
  let matchParts: string[] = [];
  let headingLines: number[] = [];
  let htmlDepth = 0;

  const flush = () => {
    if (buf.length === 0) return;
    groups.push({
      stableKey: stableParts.join('\n|BLK|\n'),
      matchKey: matchParts.join('\n|BLK|\n'),
      tokens: buf,
      headingLines
    });
    buf = [];
    stableParts = [];
    matchParts = [];
    headingLines = [];
  };

  for (const token of tokensToKeep) {
    if (token.type === 'space' && htmlDepth === 0) continue;
    buf.push(token);
    const fnSig = tokenFootnoteSig(token);
    if (token.type === 'heading' && Number.isInteger(token.srcLine)) {
      headingLines.push(token.srcLine);
      const part = `h:${token.depth}:${token.raw}${fnSig}`;
      stableParts.push(part);
      matchParts.push(part);
    } else if (token.__mermaid) {
      const m = token.__mermaid;
      const cacheKey = `${m.hash}-std`;
      const stable = `m:${m.index}:${m.hash}:${m.curve || ''}`;
      stableParts.push(stable);
      // svgCache から消えた図は未変更スキップさせず再描画対象にする（保存は安定キーで行う）
      matchParts.push(hasSvgCache(cacheKey) ? stable : `miss:${generation}:${m.index}`);
    } else if (token.__structurizr) {
      const s = token.__structurizr;
      const stable = `s:${s.index}:${s.contentHash}:${s.initialViewKey || ''}:${s.layoutPath || ''}:${s.folderCtx || ''}`;
      stableParts.push(stable);
      matchParts.push(stable);
    } else if (token.__plantuml) {
      const p = token.__plantuml;
      const stable = `p:${p.index}:${p.contentHash}`;
      stableParts.push(stable);
      matchParts.push(stable);
    } else if (token.__gitgraph) {
      const g = token.__gitgraph;
      const cacheKey = `${g.hash}-std`;
      const stable = `g:${g.index}:${g.hash}:${g.optsSig || ''}`;
      stableParts.push(stable);
      matchParts.push(hasSvgCache(cacheKey) ? stable : `miss:${generation}:${g.index}`);
    } else {
      const part = `${token.type}:${token.raw}${fnSig}`;
      stableParts.push(part);
      matchParts.push(part);
    }
    if (token.type === 'html' && !token.__mermaid && !token.__structurizr && !token.__plantuml && !token.__gitgraph && !token.__isTree && !token.__isFootnotes) {
      htmlDepth += htmlTagBalance(token.raw || '');
      if (htmlDepth < 0) return null;
    }
    if (htmlDepth === 0) flush();
  }
  if (htmlDepth !== 0) return null;
  flush();
  return groups;
}

// Visualモード用に最上位トークン列を章（H2 区切り）単位のスラブグループへ分割する（#251）
export function buildVisSlabGroups(
  tokensToKeep: any[],
  frontMatterHtml: string,
  generation: number,
  modeTag: string,
  hasSvgCache: (cacheKey: string) => boolean,
  extractHeadingText: (token: any) => string,
  parseHeadingNo: (text: string) => { headingNo: string | null; title: string }
): VisSlabPlan | null {
  const groups: VisSlabGroup[] = [];
  const agenda: AgendaItem[] = [];
  let h1Title = '';
  let seenFirstH1 = false;
  let sectionCounter = 0;
  let htmlDepth = 0;

  let curTokens: any[] = [];
  let curStable: string[] = [];
  let curMatch: string[] = [];
  let curLines: number[] = [];
  let curStageNo: number | null = null;
  let curFrontMatter = frontMatterHtml;
  let curStripFirstH1 = false;
  let isFirstGroup = true;

  const flush = () => {
    if (curTokens.length === 0 && !curFrontMatter) return;
    const prefixKey = `st:${curStageNo ?? 0}|h1:${curStripFirstH1 ? 1 : 0}|fm:${curFrontMatter}`;
    groups.push({
      stableKey: `${prefixKey}\n|SLAB|\n${curStable.join('\n|T|\n')}`,
      matchKey: `${prefixKey}\n|SLAB|\n${curMatch.join('\n|T|\n')}`,
      tokens: curTokens,
      headingLines: curLines,
      stageNo: curStageNo,
      frontMatterHtml: curFrontMatter,
      stripFirstH1: curStripFirstH1
    });
    curTokens = [];
    curStable = [];
    curMatch = [];
    curLines = [];
    curStageNo = null;
    curFrontMatter = '';
    curStripFirstH1 = false;
    isFirstGroup = false;
  };

  for (const token of tokensToKeep) {
    if (token.type === 'html' && !token.__mermaid && !token.__structurizr && !token.__plantuml && !token.__gitgraph && !token.__isTree && !token.__isFootnotes) {
      // 生 HTML 内に見出しが含まれる場合は DOM 分割とずれうるため全体描画へフォールバック
      if (/<h[12]\b/i.test(token.raw || '')) return null;
      htmlDepth += htmlTagBalance(token.raw || '');
      if (htmlDepth < 0) return null;
    }

    if (htmlDepth === 0 && token.type === 'heading' && token.depth === 2) {
      flush();
      sectionCounter++;
      curStageNo = sectionCounter;
      const targetStr = String(sectionCounter).padStart(2, '0');
      const { headingNo, title } = parseHeadingNo(extractHeadingText(token));
      agenda.push({ target: targetStr, no: headingNo, title });
    }

    if (token.type === 'space' && htmlDepth === 0 && curTokens.length === 0 && !curFrontMatter) {
      continue;
    }

    let isStrippedH1 = false;
    if (htmlDepth === 0 && token.type === 'heading' && token.depth === 1 && !seenFirstH1) {
      if (!isFirstGroup || curStageNo !== null) return null;
      seenFirstH1 = true;
      curStripFirstH1 = true;
      isStrippedH1 = true;
      h1Title = extractHeadingText(token);
    }

    curTokens.push(token);
    const fnSig = tokenFootnoteSig(token);
    if (token.type === 'heading' && Number.isInteger(token.srcLine)) {
      if (!isStrippedH1) curLines.push(token.srcLine);
      const part = `h:${token.depth}:${token.raw}${fnSig}`;
      curStable.push(part);
      curMatch.push(part);
    } else if (token.__mermaid) {
      const m = token.__mermaid;
      const cacheKey = `${m.hash}-${modeTag}`;
      const stable = `m:${m.index}:${m.hash}:${m.curve || ''}`;
      curStable.push(stable);
      curMatch.push(hasSvgCache(cacheKey) ? stable : `miss:${generation}:${m.index}`);
    } else if (token.__structurizr) {
      const s = token.__structurizr;
      const stable = `s:${s.index}:${s.contentHash}:${s.initialViewKey || ''}:${s.layoutPath || ''}:${s.folderCtx || ''}`;
      curStable.push(stable);
      curMatch.push(stable);
    } else if (token.__plantuml) {
      const p = token.__plantuml;
      const stable = `p:${p.index}:${p.contentHash}`;
      curStable.push(stable);
      curMatch.push(stable);
    } else if (token.__gitgraph) {
      const g = token.__gitgraph;
      const cacheKey = `${g.hash}-${modeTag}`;
      const stable = `g:${g.index}:${g.hash}:${g.optsSig || ''}`;
      curStable.push(stable);
      curMatch.push(hasSvgCache(cacheKey) ? stable : `miss:${generation}:${g.index}`);
    } else {
      const part = `${token.type}:${token.raw}${fnSig}`;
      curStable.push(part);
      curMatch.push(part);
    }
  }

  if (htmlDepth !== 0) return null;
  flush();
  return { groups, h1Title, agenda };
}

// 残りの未描画ブロック候補の座標一覧から、可視領域に最も近い 1 件の配列インデックスを選ぶ（可視領域内を最優先）
export function pickClosestDirtyBlockIndex(
  candidates: ReadonlyArray<{ rectTop: number; rectBottom: number } | null>,
  vpTop: number,
  vpBottom: number
): number {
  if (candidates.length <= 1 || vpBottom <= vpTop) return 0;
  const vpCenter = (vpTop + vpBottom) / 2;
  let bestIdx = 0;
  let bestInView = false;
  let bestDist = Infinity;
  for (let i = 0; i < candidates.length; i++) {
    const c = candidates[i];
    if (!c) continue;
    const inView = c.rectBottom >= vpTop && c.rectTop <= vpBottom;
    const dist = inView ? Math.max(0, c.rectTop - vpTop) : Math.abs((c.rectTop + c.rectBottom) / 2 - vpCenter);
    if ((inView && !bestInView) || (inView === bestInView && dist < bestDist)) {
      bestIdx = i;
      bestInView = inView;
      bestDist = dist;
    }
  }
  return bestIdx;
}

// PlantUML シーケンス図コードブロックをハッシュ一致で特定し、Mermaid ブロックへ置換する（FR-PLANTUML-004, DD-PLANTUML-015）
export function replacePlantUmlSequenceBlockByHash(
  src: string,
  targetHash: string,
  convert: (trimmedBody: string) => { convertible: boolean; mermaidCode?: string }
): { replaced: boolean; nextSrc: string } {
  const fenceRe = /(^[ \t]{0,3})(`{3,}|~{3,})[ \t]*(?:plantuml|puml)(?:[ \t][^\r\n]*)?(\r?\n)([\s\S]*?)^[ \t]{0,3}\2[ \t]*(?=\r?$)/gim;
  let replaced = false;
  const nextSrc = src.replace(fenceRe, (match, indent: string, fence: string, nl: string, body: string) => {
    if (replaced) return match;
    const trimmedBody = body.replace(/\r\n?/g, '\n').trim();
    if (fnv1aHash(trimmedBody) !== targetHash) return match;
    const conv = convert(trimmedBody);
    if (!conv.convertible || !conv.mermaidCode) return match;
    replaced = true;
    const mermaidOut = nl === '\r\n' ? conv.mermaidCode.replace(/\r?\n/g, '\r\n') : conv.mermaidCode;
    return `${indent}${fence}mermaid${nl}${mermaidOut}${nl}${indent}${fence}`;
  });
  return { replaced, nextSrc };
}
