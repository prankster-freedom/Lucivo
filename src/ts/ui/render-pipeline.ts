// @ts-nocheck
// メイン描画パイプライン（高速モード差分ブロック描画 #235、Visual モード差分スラブ描画 #251、非同期 Mermaid 描画）と図ビューポート操作
import { state, runtime } from './state';
import { syncEditorHighlight } from './editor-highlight';
import { rebuildFollowIndex, rebuildFollowIndexFromEntries, scheduleFollow } from './editor-follow';
import { parseDocumentForRender } from './render-pipeline-parse';
import { commitStandardIncremental } from './render-pipeline-standard';
import {
  commitFullFallback,
  commitVisualIncremental,
  mountStage,
  scheduleVisualStageAndPageFit
} from './render-pipeline-visual';
import { scheduleDiagramHydration } from './render-pipeline-diagrams';
import {
  bindViewportInteractionsWithRerender,
  downloadDiagramPng
} from './render-pipeline-interactions';

export { downloadDiagramPng, mountStage };

// scope: 新規にバインドする範囲、rootContainer: 表示中の全体コンテナ
export function bindViewportInteractions(scope, rootContainer = scope) {
  bindViewportInteractionsWithRerender(scope, rootContainer, renderApp);
}

export function renderApp() {
  const t0 = performance.now();
  const rawMarkdown = (document.getElementById('markdown-editor') as HTMLTextAreaElement).value;
  syncEditorHighlight(false);
  if (!runtime.isInputRender) runtime.caretState.dirty = true;
  runtime.isInputRender = false;

  const { yaml, frontMatterHtml, mermaidBlocks, tokensToKeep, links } = parseDocumentForRender(rawMarkdown);

  const stdContainer = document.getElementById('standard-doc-container');
  const visContainer = document.getElementById('visual-stage-container');
  const stdWrapper = document.getElementById('standard-doc-wrapper');
  const isVisual = state.isVisualMode;
  const generation = ++runtime.renderGeneration;
  const isEmpty = rawMarkdown.trim() === '';

  const dirtyBlocks: any[] = [];
  const cachedKeys = new Map<number, string>();
  const activeContainer = isVisual ? visContainer : stdContainer;
  const modeTag = isVisual ? `vis-${state.infographicStyle}` : 'std';

  // 高速モードの差分ブロック再描画（#235, DD-WORKSPACE-083）
  let usedIncremental = false;
  let visualPatchedScopes: HTMLElement[] | null = null;
  let visHeroChanged = false;

  if (!isVisual && !isEmpty) {
    usedIncremental = commitStandardIncremental({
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
      bindInteractions: bindViewportInteractions
    });
  }

  // Visualモードの章（スラブ）単位の差分組み直しと content-visibility（#251, #329）
  if (isVisual && !isEmpty) {
    const visRes = commitVisualIncremental({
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
      bindInteractions: bindViewportInteractions
    });
    usedIncremental = visRes.usedIncremental;
    visualPatchedScopes = visRes.visualPatchedScopes;
    visHeroChanged = visRes.visHeroChanged;
  }

  if (!usedIncremental) {
    commitFullFallback({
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
      bindInteractions: bindViewportInteractions
    });
  }

  if (usedIncremental) {
    const entries = isVisual ? runtime.prevVisCache?.slabs : runtime.prevStdCache?.blocks;
    rebuildFollowIndexFromEntries(entries || []);
  } else {
    rebuildFollowIndex(activeContainer);
  }

  scheduleVisualStageAndPageFit(isVisual, activeContainer, visualPatchedScopes, visHeroChanged);
  if (document.activeElement && document.activeElement.id === 'markdown-editor') scheduleFollow();

  scheduleDiagramHydration({
    cachedKeys,
    mermaidBlocks,
    dirtyBlocks,
    activeContainer,
    generation,
    isVisual,
    onRerender: renderApp
  });
  runtime.lastRenderMs = performance.now() - t0;
}
