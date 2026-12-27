// @ts-nocheck
// Visual モードの章（スラブ）単位差分描画・全体フォールバック・舞台/ページ割りスケジューリング（#251, #329, ARC-VISUAL-009, ARC-VISUAL-014）
import { getLang } from '../i18n';
import { applyReadableFit, batchUpdateSlabSplits } from '../diagram/svg-postprocess';
import {
  sanitizeMarkdownHtml,
  postProcessDetachedFragment,
  postProcessConnectedScope
} from './fragment-renderer';
import {
  buildVisualSlabElementFromContainer,
  buildVisualHeroAndEndCard,
  buildVisualStageHtml,
  enhanceSingleSvgHero,
  parseVisualHeadingNumber
} from './visual-stage';
import { applyToneToVisualStage } from './view-controls';
import {
  mountStageWithHost,
  resetStageLights,
  unmountStageLights
} from './stage-host';
import { requestPageFit, removePageWithContinuations, releaseTucked } from './page-fit';
import { applyUpdateCheckState } from './update-check';
import { getEmptyGuideHtml, state, svgCache, runtime } from './state';
import {
  buildHeroStructKey,
  buildVisEnvKey,
  buildVisSlabGroups,
  computePrefixSuffixDiff,
  type VisSlabEntry,
  type VisSlabGroup
} from './render-pipeline-plan';
import { splitContainerNodesBySep } from './render-pipeline-standard';

const headingTextCache = new Map<string, string>();

// 1 見出しトークンから描画後のプレーンテキストを取り出す（buildVisualStageHtml と完全一致させるため）
// インライン記法・HTML・エスケープを含まない通常の見出しは DOMPurify・DOM 生成を省き、それ以外もキャッシュする（#329）
function headingTokenText(token: any, links: Record<string, any>, linksSig: string): string {
  const rawText = typeof token.text === 'string' ? token.text : '';
  if (rawText && !/[*_`~<\[&\\!:]/.test(rawText)) {
    return rawText;
  }
  const cacheKey = `${linksSig}\0${token.raw || rawText}`;
  const cached = headingTextCache.get(cacheKey);
  if (cached !== undefined) return cached;
  const slice: any = [token];
  slice.links = links;
  const clean = sanitizeMarkdownHtml(marked.parser(slice));
  const tmp = document.createElement('div');
  tmp.innerHTML = clean;
  const heading = tmp.querySelector('h1, h2, h3, h4, h5, h6');
  const text = (heading || tmp).textContent || '';
  if (headingTextCache.size > 1000) headingTextCache.clear();
  headingTextCache.set(cacheKey, text);
  return text;
}

function collectSlabHeadings(el: HTMLElement | null): HTMLElement[] {
  if (!el) return [];
  return Array.from(el.querySelectorAll('[data-src-line]')) as HTMLElement[];
}

function renderVisualSlabElementsBatch(
  targetGroups: VisSlabGroup[],
  links: Record<string, any>,
  sepAttrValue: string,
  mermaidBlocks: any[],
  dirtyBlocks: any[],
  cachedKeys: Map<number, string>,
  modeTag: string,
  visContainer: HTMLElement,
  bindInteractions: (scope: HTMLElement, rootContainer?: HTMLElement) => void
): (HTMLElement | null)[] {
  if (targetGroups.length === 0) return [];
  const sep = `<span data-lucivo-blk-sep="${sepAttrValue}"></span>`;
  const rawHtml = targetGroups.map(group => {
    const slice: any = [...group.tokens];
    slice.links = links;
    return (group.frontMatterHtml || '') + marked.parser(slice);
  }).join(sep);
  const cleanHtml = sanitizeMarkdownHtml(rawHtml);
  const batchHolder = document.createElement('div');
  batchHolder.innerHTML = cleanHtml;
  const buckets = splitContainerNodesBySep(batchHolder, targetGroups.length, sepAttrValue);
  const slabTemp = document.createElement('div');

  return targetGroups.map((group, idx) => {
    slabTemp.textContent = '';
    const nodes = buckets[idx];
    for (let k = 0; k < nodes.length; k++) {
      slabTemp.appendChild(nodes[k]);
    }
    const slabEl = buildVisualSlabElementFromContainer(slabTemp, group.stageNo, group.stripFirstH1);
    if (!slabEl) return null;
    postProcessDetachedFragment(slabEl, {
      isVisual: true,
      modeTag,
      mermaidBlocks,
      dirtyBlocks,
      cachedKeys,
      syncMathEmoji: false,
      bindInteractions,
      rootContainer: visContainer
    });
    enhanceSingleSvgHero(slabEl);
    return slabEl;
  });
}

function updateVisualSlabHeadingLines(entry: VisSlabEntry, nextLines: number[]) {
  if (!entry.el) {
    entry.headingLines = nextLines;
    return;
  }
  if (entry.headingLines.length === nextLines.length && entry.headingLines.every((v, i) => v === nextLines[i])) return;
  const els = entry.headingEls;
  const len = Math.min(els.length, nextLines.length);
  for (let k = 0; k < len; k++) {
    els[k].dataset.srcLine = String(nextLines[k]);
  }
  entry.headingLines = nextLines;
}

function htmlToSingleElement(html: string): HTMLElement | null {
  if (!html) return null;
  const holder = document.createElement('div');
  holder.innerHTML = html.trim();
  return holder.firstElementChild as HTMLElement | null;
}

export interface VisualCommitContext {
  yaml: string | null;
  tokensToKeep: any[];
  frontMatterHtml: string;
  links: Record<string, any>;
  mermaidBlocks: any[];
  dirtyBlocks: any[];
  cachedKeys: Map<number, string>;
  generation: number;
  modeTag: string;
  stdContainer: HTMLElement;
  visContainer: HTMLElement;
  stdWrapper: HTMLElement;
  bindInteractions: (scope: HTMLElement, rootContainer?: HTMLElement) => void;
}

export interface VisualCommitResult {
  usedIncremental: boolean;
  visualPatchedScopes: HTMLElement[] | null;
  visHeroChanged: boolean;
}

// Visualモードの章（スラブ）単位の差分組み直しと content-visibility（#251, #329）
export function commitVisualIncremental(ctx: VisualCommitContext): VisualCommitResult {
  const {
    yaml,
    tokensToKeep,
    frontMatterHtml,
    links,
    mermaidBlocks,
    dirtyBlocks,
    cachedKeys,
    generation,
    modeTag,
    stdContainer,
    visContainer,
    stdWrapper,
    bindInteractions
  } = ctx;

  runtime.prevStdCache = null;
  runtime.stdPendingGeneration = 0;
  const linksSig = JSON.stringify(links);
  const visPlan = buildVisSlabGroups(
    tokensToKeep,
    frontMatterHtml,
    generation,
    modeTag,
    key => svgCache.has(key),
    token => headingTokenText(token, links, linksSig),
    parseVisualHeadingNumber
  );
  if (!visPlan) {
    return { usedIncremental: false, visualPatchedScopes: null, visHeroChanged: false };
  }

  const { groups, h1Title, agenda } = visPlan;
  const envKey = buildVisEnvKey({
    appearance: state.appearance,
    palette: state.palette,
    tone: state.tone,
    infographicStyle: state.infographicStyle,
    ambientEffectsEnabled: state.ambientEffectsEnabled,
    showFrontMatter: state.showFrontMatter,
    openedFolderName: runtime.openedFolder?.name,
    currentFolderPath: runtime.currentFolderPath,
    currentRemoteFetchUrl: runtime.currentRemoteFetchUrl,
    currentFileName: runtime.currentFileName,
    lang: getLang()
  });
  const { heroHtml, endCardHtml } = buildVisualHeroAndEndCard(h1Title, yaml, agenda, mermaidBlocks.length);
  const heroKey = heroHtml;
  const heroStructKey = buildHeroStructKey(h1Title, yaml, agenda, mermaidBlocks.length);
  const endCardKey = endCardHtml;
  const prevVisCache = runtime.prevVisCache;
  const canPatchVis = Boolean(
    prevVisCache
    && runtime.visPendingGeneration === 0
    && prevVisCache.envKey === envKey
    && prevVisCache.linksSig === linksSig
    && prevVisCache.mermaidCount === mermaidBlocks.length
    && (prevVisCache.wrap.parentNode === visContainer || prevVisCache.wrap.parentNode === null)
    && (!prevVisCache.heroEl || prevVisCache.heroEl.parentNode === prevVisCache.wrap)
    && (!prevVisCache.endCardEl || prevVisCache.endCardEl.parentNode === prevVisCache.wrap)
    && prevVisCache.slabs.every(
      s => !s.el || s.el.parentNode === prevVisCache.wrap || (s.el.classList.contains('is-pf-tucked') && prevVisCache.wrap.contains(s.el))
    )
  );

  stdWrapper.classList.add('hidden');
  stdContainer.innerHTML = '';
  visContainer.classList.remove('hidden');

  if (canPatchVis && prevVisCache) {
    let visHeroChanged = false;
    const wrap = prevVisCache.wrap;
    const wasDetached = wrap.parentNode !== visContainer;
    if (wasDetached) {
      visContainer.innerHTML = '';
      visContainer.appendChild(wrap);
      applyToneToVisualStage(visContainer);
    }
    const prev = prevVisCache.slabs;
    let heroEl = prevVisCache.heroEl;
    let endCardEl = prevVisCache.endCardEl;

    // 1. 表紙（hero）の差分更新（H2 見出し文字列だけが変わった場合は目次項目のみその場で更新して表紙要素を保つ #329）
    if (prevVisCache.heroKey !== heroKey) {
      visHeroChanged = true;
      let updatedInPlace = false;
      if (heroEl && heroHtml && prevVisCache.heroStructKey === heroStructKey) {
        const titleEls = heroEl.querySelectorAll('.vs-cover-agenda-item .vs-cover-agenda-title');
        if (titleEls.length === agenda.length) {
          for (let k = 0; k < agenda.length; k++) {
            if (titleEls[k].textContent !== agenda[k].title) {
              titleEls[k].textContent = agenda[k].title;
            }
          }
          updatedInPlace = true;
        }
      }
      if (!updatedInPlace) {
        const nextHero = htmlToSingleElement(heroHtml);
        if (heroEl && nextHero) {
          heroEl.replaceWith(nextHero);
        } else if (heroEl && !nextHero) {
          heroEl.remove();
        } else if (!heroEl && nextHero) {
          wrap.insertBefore(nextHero, wrap.firstChild);
        }
        heroEl = nextHero;
      }
    }

    // 2. スラブ列の prefix / suffix マッチング
    const { prefix, suffix, removedStart, removedEnd, addedStart, addedEnd } = computePrefixSuffixDiff(prev, groups);

    // 冊子で追い込んだ章（ARC-VISUAL-014）を、基準ノード探索より前に変更区間とその前後で元の位置へ戻す。
    // 受けるページを除くと追い込んだ未変更の章も消え、追い込んだ章を基準ノードにすると wrap 直下でなく挿入できないため
    if (removedStart < removedEnd || addedStart < addedEnd) {
      for (let i = Math.max(0, removedStart - 1); i <= Math.min(prev.length - 1, removedEnd); i++) {
        releaseTucked(prev[i].el);
      }
    }

    // 差し替え位置の基準ノード（後続未変更スラブ、なければエンドカード）
    let anchorNode: ChildNode | null = null;
    for (let i = removedEnd; i < prev.length && !anchorNode; i++) {
      if (prev[i].el && prev[i].el!.parentNode === wrap) anchorNode = prev[i].el;
    }
    if (!anchorNode && endCardEl) anchorNode = endCardEl;

    // 変更区間の旧スラブのみライト解除＆DOM 除去
    for (let i = removedStart; i < removedEnd; i++) {
      const oldEl = prev[i].el;
      if (oldEl) {
        unmountStageLights(oldEl);
        removePageWithContinuations(oldEl);
      }
    }

    // 変更区間のスラブを一括サニタイズ＆直接 DOM 構築して挿入
    const addedEntries: VisSlabEntry[] = [];
    const insertedEls: HTMLElement[] = [];
    if (addedStart < addedEnd) {
      const sliceGroups = groups.slice(addedStart, addedEnd);
      const builtEls = renderVisualSlabElementsBatch(
        sliceGroups,
        links,
        `v${generation}`,
        mermaidBlocks,
        dirtyBlocks,
        cachedKeys,
        modeTag,
        visContainer,
        bindInteractions
      );
      const frag = document.createDocumentFragment();
      for (let k = 0; k < sliceGroups.length; k++) {
        const g = sliceGroups[k];
        const el = builtEls[k];
        if (el) {
          frag.appendChild(el);
          insertedEls.push(el);
        }
        addedEntries.push({
          key: g.stableKey,
          el,
          headingLines: g.headingLines,
          headingEls: collectSlabHeadings(el)
        });
      }
      wrap.insertBefore(frag, anchorNode);
    }

    // 3. エンドカードの差分更新
    if (prevVisCache.endCardKey !== endCardKey) {
      const nextEnd = htmlToSingleElement(endCardHtml);
      if (endCardEl && nextEnd) {
        endCardEl.replaceWith(nextEnd);
      } else if (endCardEl && !nextEnd) {
        endCardEl.remove();
      } else if (!endCardEl && nextEnd) {
        wrap.appendChild(nextEnd);
      }
      endCardEl = nextEnd;
    }

    // 4. 未変更スラブの行番号更新とキャッシュ再構築
    const nextSlabs: VisSlabEntry[] = [];
    for (let i = 0; i < prefix; i++) {
      updateVisualSlabHeadingLines(prev[i], groups[i].headingLines);
      nextSlabs.push(prev[i]);
    }
    nextSlabs.push(...addedEntries);
    for (let i = 0; i < suffix; i++) {
      const entry = prev[removedEnd + i];
      updateVisualSlabHeadingLines(entry, groups[addedEnd + i].headingLines);
      nextSlabs.push(entry);
    }

    runtime.prevVisCache = {
      envKey,
      linksSig,
      mermaidCount: mermaidBlocks.length,
      wrap,
      heroKey,
      heroStructKey,
      heroEl,
      endCardKey,
      endCardEl,
      slabs: nextSlabs
    };

    wrap.classList.toggle('has-content-visibility', nextSlabs.length >= 20);
    // 接続後に解決系（ローカル画像・数式・絵文字・Fit）を追加スラブに対してのみ実行
    const emptyKeys = new Map<number, string>();
    insertedEls.forEach(el => {
      postProcessConnectedScope(el, { cachedKeys: emptyKeys, fitRoot: visContainer, forceMathEmoji: true });
    });
    if (cachedKeys.size > 0) {
      const splitSlabs: Element[] = [];
      cachedKeys.forEach((cacheKey, idx) => {
        const slab = applyReadableFit(visContainer.querySelector(`[data-stage-index="${idx}"] > svg`), cacheKey, true);
        if (slab) splitSlabs.push(slab);
      });
      if (splitSlabs.length > 0) batchUpdateSlabSplits(splitSlabs);
    }
    // モード往復で切り離し状態から再接続した場合は舞台照明とページ割りを全体へ適用し、通常編集時は変更章のみに絞る
    return {
      usedIncremental: true,
      visualPatchedScopes: wasDetached ? null : insertedEls,
      visHeroChanged
    };
  }

  // Visual 初回または環境変更時: 全グループを 1 回の一括サニタイズ＋直接 DOM 構築で組み上げてキャッシュを構築
  resetStageLights();
  const ambientClass = state.ambientEffectsEnabled ? ' has-ambient-effects' : '';
  const wrap = document.createElement('div');
  wrap.className = `exhibition-wrap vs-theme-${state.infographicStyle}${ambientClass}`;

  const heroEl = htmlToSingleElement(heroHtml);
  if (heroEl) wrap.appendChild(heroEl);

  const builtEls = renderVisualSlabElementsBatch(
    groups,
    links,
    `v${generation}`,
    mermaidBlocks,
    dirtyBlocks,
    cachedKeys,
    modeTag,
    visContainer,
    bindInteractions
  );
  const slabEntries: VisSlabEntry[] = [];
  for (let i = 0; i < groups.length; i++) {
    const g = groups[i];
    const el = builtEls[i];
    if (el) wrap.appendChild(el);
    slabEntries.push({
      key: g.stableKey,
      el,
      headingLines: g.headingLines,
      headingEls: collectSlabHeadings(el)
    });
  }

  const endCardEl = htmlToSingleElement(endCardHtml);
  if (endCardEl) wrap.appendChild(endCardEl);

  visContainer.innerHTML = '';
  visContainer.appendChild(wrap);
  applyToneToVisualStage(visContainer);
  wrap.classList.toggle('has-content-visibility', slabEntries.length >= 20);

  runtime.prevVisCache = {
    envKey,
    linksSig,
    mermaidCount: mermaidBlocks.length,
    wrap,
    heroKey,
    heroStructKey,
    heroEl,
    endCardKey,
    endCardEl,
    slabs: slabEntries
  };

  postProcessConnectedScope(visContainer, { cachedKeys, fitRoot: visContainer, forceMathEmoji: true });
  return { usedIncremental: true, visualPatchedScopes: null, visHeroChanged: false };
}

export interface FullFallbackCommitContext {
  yaml: string | null;
  tokensToKeep: any[];
  frontMatterHtml: string;
  mermaidBlocks: any[];
  dirtyBlocks: any[];
  cachedKeys: Map<number, string>;
  isVisual: boolean;
  isEmpty: boolean;
  modeTag: string;
  stdContainer: HTMLElement;
  visContainer: HTMLElement;
  stdWrapper: HTMLElement;
  activeContainer: HTMLElement;
  bindInteractions: (scope: HTMLElement, rootContainer?: HTMLElement) => void;
}

// 差分適用できない場合（空文書・生 HTML 見出し・タグ不均衡等）の全体再描画フォールバック
export function commitFullFallback(ctx: FullFallbackCommitContext) {
  const {
    yaml,
    tokensToKeep,
    frontMatterHtml,
    mermaidBlocks,
    dirtyBlocks,
    cachedKeys,
    isVisual,
    isEmpty,
    modeTag,
    stdContainer,
    visContainer,
    stdWrapper,
    activeContainer,
    bindInteractions
  } = ctx;

  runtime.prevStdCache = null;
  runtime.prevVisCache = null;
  resetStageLights();
  const rawHtml = frontMatterHtml + marked.parser(tokensToKeep);
  const cleanHtml = sanitizeMarkdownHtml(rawHtml);

  if (isVisual) {
    stdWrapper.classList.add('hidden');
    stdContainer.innerHTML = '';
    visContainer.classList.remove('hidden');
    visContainer.innerHTML = isEmpty
      ? `<div class="exhibition-wrap"><section class="exhibition-slab">${getEmptyGuideHtml()}</section></div>`
      : buildVisualStageHtml(cleanHtml, yaml);
    applyToneToVisualStage(visContainer);
    const wrap = visContainer.querySelector('.exhibition-wrap');
    if (wrap) {
      wrap.classList.toggle('has-content-visibility', !isEmpty && wrap.querySelectorAll(':scope > .exhibition-slab').length >= 20);
    }
  } else {
    visContainer.classList.add('hidden');
    visContainer.innerHTML = '';
    stdWrapper.classList.remove('hidden');
    stdContainer.innerHTML = isEmpty ? getEmptyGuideHtml() : cleanHtml;
    // 長い文書（200 ブロック以上）のみ画面外ブロックのレイアウト・描画を省く（#238）
    stdContainer.classList.toggle('has-content-visibility', !isEmpty && stdContainer.children.length >= 200);
  }

  if (isEmpty) applyUpdateCheckState(activeContainer);
  postProcessDetachedFragment(activeContainer, {
    isVisual,
    modeTag,
    mermaidBlocks,
    dirtyBlocks,
    cachedKeys,
    syncMathEmoji: false,
    bindInteractions
  });
  postProcessConnectedScope(activeContainer, { cachedKeys, fitRoot: activeContainer, forceMathEmoji: true });
  if (isVisual) {
    activeContainer.querySelectorAll('.exhibition-slab').forEach(s => enhanceSingleSvgHero(s as HTMLElement));
  }
}

// Visualモードの図に舞台演出を取り付ける。読み込みを待つ間に DOM が作り直された場合は何もしない
export function mountStage(container) {
  if (!container) return;
  mountStageWithHost(container);
}

// 描画コミット後の舞台演出・版面ページ割りスケジューリング（ARC-VISUAL-009）
export function scheduleVisualStageAndPageFit(
  isVisual: boolean,
  activeContainer: HTMLElement,
  visualPatchedScopes: HTMLElement[] | null,
  visHeroChanged: boolean
) {
  if (visualPatchedScopes !== null) {
    visualPatchedScopes.forEach(scope => mountStage(scope));
  } else {
    mountStage(activeContainer);
  }
  // 版面の比率とページ割り（ARC-VISUAL-009）: 全体の描画はすべての章、差分の描画は差し込んだ章（と変更された場合の表紙）を決め直す
  if (!isVisual) {
    requestPageFit(null);
  } else if (visualPatchedScopes !== null) {
    const heroForFit = visHeroChanged ? runtime.prevVisCache?.heroEl : null;
    requestPageFit(heroForFit ? [...visualPatchedScopes, heroForFit] : visualPatchedScopes);
  } else {
    requestPageFit('all');
  }
}
