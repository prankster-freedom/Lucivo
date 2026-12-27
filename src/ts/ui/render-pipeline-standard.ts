// @ts-nocheck
// 高速モード（Standard）の差分ブロック再描画とセパレータ分割（#235, #329, DD-WORKSPACE-083）
import { applyReadableFit } from '../diagram/svg-postprocess';
import { resolveFolderImages } from '../markdown/local-images';
import { renderMath } from '../markdown/math-and-headings';
import { renderEmoji } from '../markdown/emoji';
import {
  sanitizeMarkdownHtml,
  postProcessDetachedFragment,
  postProcessConnectedScope
} from './fragment-renderer';
import { resetStageLights } from './stage-host';
import { state, svgCache, runtime } from './state';
import {
  buildStdBlockGroups,
  buildStdEnvKey,
  computePrefixSuffixDiff,
  type StdBlockEntry,
  type StdBlockGroup
} from './render-pipeline-plan';

function collectNodesHeadings(nodes: ChildNode[]): HTMLElement[] {
  const out: HTMLElement[] = [];
  for (const node of nodes) {
    if (node.nodeType !== 1) continue;
    const el = node as HTMLElement;
    if (el.hasAttribute('data-src-line')) {
      out.push(el);
    } else if (el.childElementCount > 0) {
      el.querySelectorAll('[data-src-line]').forEach(h => out.push(h as HTMLElement));
    }
  }
  return out;
}

function renderGroupSliceHtml(groups: StdBlockGroup[], links: Record<string, any>, sepAttrValue: string): string {
  const sep = `<span data-lucivo-blk-sep="${sepAttrValue}"></span>`;
  return groups.map(g => {
    if (g.isFrontMatter) return g.html || '';
    const slice: any = [...g.tokens];
    slice.links = links;
    return marked.parser(slice);
  }).join(sep);
}

// セパレータ要素でコンテナ直下の子ノード列をグループ単位に分割し、セパレータを除去する
export function splitContainerNodesBySep(container: HTMLElement, groupCount: number, sepAttrValue: string): ChildNode[][] {
  const buckets: ChildNode[][] = Array.from({ length: groupCount }, () => []);
  let idx = 0;
  const children = Array.from(container.childNodes);
  for (const node of children) {
    if (node.nodeType === 1 && (node as HTMLElement).getAttribute('data-lucivo-blk-sep') === sepAttrValue) {
      node.remove();
      if (idx + 1 < groupCount) idx++;
    } else {
      buckets[idx].push(node);
    }
  }
  return buckets;
}

function updateGroupHeadingLines(entry: StdBlockEntry, nextLines: number[]) {
  if (entry.headingLines.length === nextLines.length && entry.headingLines.every((v, i) => v === nextLines[i])) return;
  const els = entry.headingEls;
  const len = Math.min(els.length, nextLines.length);
  for (let k = 0; k < len; k++) {
    els[k].dataset.srcLine = String(nextLines[k]);
  }
  entry.headingLines = nextLines;
}

export interface StandardCommitContext {
  tokensToKeep: any[];
  frontMatterHtml: string;
  links: Record<string, any>;
  mermaidBlocks: any[];
  dirtyBlocks: any[];
  cachedKeys: Map<number, string>;
  generation: number;
  stdContainer: HTMLElement;
  visContainer: HTMLElement;
  stdWrapper: HTMLElement;
  bindInteractions: (scope: HTMLElement, rootContainer?: HTMLElement) => void;
}

// 高速モードの差分ブロック再描画（#235, DD-WORKSPACE-083）。実行できたら true を返す
export function commitStandardIncremental(ctx: StandardCommitContext): boolean {
  const {
    tokensToKeep,
    frontMatterHtml,
    links,
    mermaidBlocks,
    dirtyBlocks,
    cachedKeys,
    generation,
    stdContainer,
    visContainer,
    stdWrapper,
    bindInteractions
  } = ctx;

  // 非表示側コンテナは空にする（DD-WORKSPACE-010）が、描画完了済みの prevVisCache はメモリに保持してモード往復で再利用する
  if (runtime.visPendingGeneration !== 0) {
    runtime.prevVisCache = null;
    runtime.visPendingGeneration = 0;
  }
  resetStageLights();

  const groups = buildStdBlockGroups(tokensToKeep, frontMatterHtml, generation, key => svgCache.has(key));
  if (!groups) return false;

  const envKey = buildStdEnvKey({
    appearance: state.appearance,
    palette: state.palette,
    tone: state.tone,
    infographicStyle: state.infographicStyle,
    openedFolderName: runtime.openedFolder?.name,
    currentFolderPath: runtime.currentFolderPath,
    currentRemoteFetchUrl: runtime.currentRemoteFetchUrl
  });
  const linksSig = JSON.stringify(links);
  const prevStdCache = runtime.prevStdCache;
  const canPatch = Boolean(
    prevStdCache
    && runtime.stdPendingGeneration === 0
    && prevStdCache.envKey === envKey
    && prevStdCache.linksSig === linksSig
    && prevStdCache.mermaidCount === mermaidBlocks.length
    && prevStdCache.blocks.every(b => b.nodes.every(n => n.parentNode === stdContainer))
  );

  visContainer.classList.add('hidden');
  visContainer.innerHTML = '';
  stdWrapper.classList.remove('hidden');

  if (canPatch && prevStdCache) {
    const prev = prevStdCache.blocks;
    const { prefix, suffix, removedStart, removedEnd, addedStart, addedEnd } = computePrefixSuffixDiff(prev, groups);

    // 差し替え位置の基準ノード（後続未変更グループの先頭ノード）を先に求める
    let anchorNode: ChildNode | null = null;
    for (let i = removedEnd; i < prev.length && !anchorNode; i++) {
      if (prev[i].nodes.length > 0) anchorNode = prev[i].nodes[0];
    }

    // 変更区間の旧ノードを除去
    for (let i = removedStart; i < removedEnd; i++) {
      prev[i].nodes.forEach(n => n.remove());
    }

    // 変更区間のみ HTML 化・サニタイズ・後処理を行って挿入
    const addedEntries: StdBlockEntry[] = [];
    const insertedElements: HTMLElement[] = [];
    if (addedStart < addedEnd) {
      const sliceGroups = groups.slice(addedStart, addedEnd);
      const sepAttr = `b${generation}`;
      const sliceRaw = renderGroupSliceHtml(sliceGroups, links, sepAttr);
      const sliceClean = sanitizeMarkdownHtml(sliceRaw);
      const tmp = document.createElement('div');
      tmp.innerHTML = sliceClean;
      postProcessDetachedFragment(tmp, {
        isVisual: false,
        modeTag: 'std',
        mermaidBlocks,
        dirtyBlocks,
        cachedKeys,
        syncMathEmoji: true,
        bindInteractions,
        rootContainer: stdContainer
      });
      const buckets = splitContainerNodesBySep(tmp, sliceGroups.length, sepAttr);
      const frag = document.createDocumentFragment();
      sliceGroups.forEach((g, idx) => {
        const nodes = buckets[idx];
        nodes.forEach(n => {
          frag.appendChild(n);
          if (n.nodeType === 1) insertedElements.push(n as HTMLElement);
        });
        addedEntries.push({
          key: g.stableKey,
          nodes,
          headingLines: g.headingLines,
          headingEls: collectNodesHeadings(nodes)
        });
      });
      stdContainer.insertBefore(frag, anchorNode);
    }

    // 未変更グループ（prefix / suffix）の見出し行番号だけを更新し、キャッシュ配列を再構築
    const nextBlocks: StdBlockEntry[] = [];
    for (let i = 0; i < prefix; i++) {
      updateGroupHeadingLines(prev[i], groups[i].headingLines);
      nextBlocks.push(prev[i]);
    }
    nextBlocks.push(...addedEntries);
    for (let i = 0; i < suffix; i++) {
      const entry = prev[removedEnd + i];
      updateGroupHeadingLines(entry, groups[addedEnd + i].headingLines);
      nextBlocks.push(entry);
    }
    runtime.prevStdCache = { envKey, linksSig, mermaidCount: mermaidBlocks.length, blocks: nextBlocks };
    stdContainer.classList.toggle('has-content-visibility', stdContainer.children.length >= 200);
    // 接続後の解決系は変更区間の要素とキャッシュ済み図に対してのみ実行し、全文 DOM 走査を避ける（#329）
    for (const el of insertedElements) {
      resolveFolderImages(el);
      if (!window.katex) renderMath(el);
      if (!window.LucivoEmoji) renderEmoji(el);
    }
    cachedKeys.forEach((cacheKey, idx) => {
      applyReadableFit(stdContainer.querySelector(`[data-stage-index="${idx}"] > svg`), cacheKey);
    });
    return true;
  }

  // 初回または全体フォールバック時もセパレータ付き 1 回 sanitize でグループ境界を記録する
  const sepAttr = `b${generation}`;
  const rawHtml = renderGroupSliceHtml(groups, links, sepAttr);
  const cleanHtml = sanitizeMarkdownHtml(rawHtml);
  stdContainer.innerHTML = cleanHtml;
  postProcessDetachedFragment(stdContainer, {
    isVisual: false,
    modeTag: 'std',
    mermaidBlocks,
    dirtyBlocks,
    cachedKeys,
    syncMathEmoji: true
  });
  const buckets = splitContainerNodesBySep(stdContainer, groups.length, sepAttr);
  runtime.prevStdCache = {
    envKey,
    linksSig,
    mermaidCount: mermaidBlocks.length,
    blocks: groups.map((g, idx) => ({
      key: g.stableKey,
      nodes: buckets[idx],
      headingLines: g.headingLines,
      headingEls: collectNodesHeadings(buckets[idx])
    }))
  };
  stdContainer.classList.toggle('has-content-visibility', stdContainer.children.length >= 200);
  postProcessConnectedScope(stdContainer, { cachedKeys, fitRoot: stdContainer });
  bindInteractions(stdContainer);
  return true;
}
