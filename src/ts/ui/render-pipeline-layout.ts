// @ts-nocheck
// 手動レイアウト（Mermaid / PlantUML）のインライン適用・ブロックマウント・外部レイアウト JSON 読み込み
import { fnv1aHash } from '../utils/hash';
import { t } from '../i18n';
import { showToast } from './toast';
import { setEditorReadOnly } from './document-session';
import { updatePannable } from '../diagram/pan-zoom';
import { applyReadableFit } from '../diagram/svg-postprocess';
import { syncClusterDecorations } from '../diagram/svg-visual-styles';
import { linkSplitTerms } from './split-term-links';
import { mountStageWithHost, unmountStageLights } from './stage-host';
import { requestPageFit } from './page-fit';
import { loadFolderMermaidLayoutJson } from './folder-store';
import { requestVscodeApplyDiagramLayout } from './vscode-bridge';
import { svgCache, runtime } from './state';

export async function applyMermaidInlineLayoutToEditor(
  originalCode: string,
  nextCode: string,
  onRerender: () => void
): Promise<boolean> {
  const isVscode = typeof __LUCIVO_CHANNEL__ !== 'undefined' && __LUCIVO_CHANNEL__ === 'vscode';
  if (isVscode) {
    const res = await requestVscodeApplyDiagramLayout(originalCode, nextCode);
    if (res && res.ok) {
      showToast(t('render.mermaidLayoutAppliedToast'));
      return true;
    }
    showToast(t('render.mermaidLayoutApplyFailedToast'));
    return false;
  }

  const editor = document.getElementById('markdown-editor') as HTMLTextAreaElement | null;
  const api = window.LucivoMermaidLayout;
  if (!editor || !api || typeof api.replaceMermaidBlockInMarkdown !== 'function') return false;

  if (editor.readOnly) {
    const ok = window.confirm(t('render.mermaidLayoutConfirmEdit'));
    if (!ok) return false;
    setEditorReadOnly(false);
  }

  const res = api.replaceMermaidBlockInMarkdown(editor.value, originalCode, nextCode);
  if (res && res.replaced && res.nextMarkdown !== editor.value) {
    editor.value = res.nextMarkdown;
    onRerender();
    showToast(t('render.mermaidLayoutAppliedToast'));
    return true;
  }
  showToast(t('render.mermaidLayoutApplyFailedToast'));
  return false;
}

export async function applyPlantUmlInlineLayoutToEditor(
  originalCode: string,
  nextCode: string,
  onRerender: () => void
): Promise<boolean> {
  const isVscode = typeof __LUCIVO_CHANNEL__ !== 'undefined' && __LUCIVO_CHANNEL__ === 'vscode';
  if (isVscode) {
    const res = await requestVscodeApplyDiagramLayout(originalCode, nextCode);
    if (res && res.ok) {
      showToast(t('render.mermaidLayoutAppliedToast'));
      return true;
    }
    showToast(t('render.mermaidLayoutApplyFailedToast'));
    return false;
  }

  const editor = document.getElementById('markdown-editor') as HTMLTextAreaElement | null;
  const api = window.LucivoPlantUml;
  if (!editor || !api || typeof api.replacePlantUmlBlockInMarkdown !== 'function') return false;

  if (editor.readOnly) {
    const ok = window.confirm(t('render.mermaidLayoutConfirmEdit'));
    if (!ok) return false;
    setEditorReadOnly(false);
  }

  const res = api.replacePlantUmlBlockInMarkdown(editor.value, originalCode, nextCode);
  if (res && res.replaced && res.nextMarkdown !== editor.value) {
    editor.value = res.nextMarkdown;
    onRerender();
    showToast(t('render.mermaidLayoutAppliedToast'));
    return true;
  }
  showToast(t('render.mermaidLayoutApplyFailedToast'));
  return false;
}

export function mountMermaidLayoutForBlock(
  stageViewport: HTMLElement,
  block: any,
  isVisual: boolean,
  externalLayoutJson: string | undefined,
  onRerender: () => void
): void {
  const api = window.LucivoMermaidLayout;
  if (!api || typeof api.mountBlock !== 'function') return;
  const svgEl = stageViewport.querySelector(':scope > svg') as SVGSVGElement | null;
  const frameEl = stageViewport.closest(`#diagram-frame-${block.index}`) as HTMLElement | null;
  if (!svgEl || !frameEl) return;

  const isVscode = typeof __LUCIVO_CHANNEL__ !== 'undefined' && __LUCIVO_CHANNEL__ === 'vscode';
  const sessionKey = `${block.index}:${fnv1aHash(block.code)}`;
  api.mountBlock({
    frameEl,
    viewportEl: stageViewport,
    svgEl,
    code: block.code,
    sessionKey,
    diagramIndex: block.index,
    documentFileName: runtime.currentFileName,
    curve: block.curve || null,
    diagramId: block.diagramId,
    layoutPath: block.layoutPath,
    externalLayoutJson,
    isVscode,
    syncClusterDecorations,
    onApplyInlineMarkdown: (orig: string, next: string) => applyMermaidInlineLayoutToEditor(orig, next, onRerender),
    onSvgMutated: (updatedSvg: SVGSVGElement) => {
      if (block.cacheKey) {
        svgCache.set(block.cacheKey, updatedSvg.outerHTML);
      }
      applyReadableFit(updatedSvg, null);
      if (isVisual) {
        unmountStageLights(stageViewport);
        mountStageWithHost(stageViewport);
        linkSplitTerms(stageViewport.closest('.exhibition-slab-split'));
        requestPageFit(stageViewport);
      }
      updatePannable(stageViewport);
    }
  });
}

// キャッシュ済み Mermaid 図に対する手動レイアウト UI のマウント
export function mountCachedMermaidLayouts(
  cachedKeys: Map<number, string>,
  mermaidBlocks: any[],
  activeContainer: HTMLElement,
  isVisual: boolean,
  generation: number,
  onRerender: () => void
): void {
  if (cachedKeys.size === 0 || !window.LucivoMermaidLayout) return;
  const folderMemo = runtime.openedFolder ? new Map<string, Promise<string | undefined>>() : null;
  const defaultLayoutFile = runtime.openedFolder
    ? (window.LucivoMermaidLayout.deriveLucivoLayoutFileName?.(runtime.currentFileName) || 'untitled.lucivo-layout.json')
    : '';
  cachedKeys.forEach((cacheKey, idx) => {
    const block = mermaidBlocks[idx];
    if (!block || block.kind !== 'mermaid') return;
    const vp = activeContainer.querySelector(`[data-stage-index="${idx}"]`) as HTMLElement | null;
    if (!vp) return;
    if (!folderMemo) {
      mountMermaidLayoutForBlock(vp, { ...block, cacheKey }, isVisual, undefined, onRerender);
      return;
    }
    const layoutCacheKey = block.layoutPath ? `explicit:${block.layoutPath}` : `default:${defaultLayoutFile}`;
    if (!folderMemo.has(layoutCacheKey)) {
      folderMemo.set(layoutCacheKey, loadFolderMermaidLayoutJson(block.layoutPath, defaultLayoutFile));
    }
    void folderMemo.get(layoutCacheKey)!.then(extJson => {
      if (generation !== runtime.renderGeneration || !vp.isConnected) return;
      mountMermaidLayoutForBlock(vp, { ...block, cacheKey }, isVisual, extJson, onRerender);
    });
  });
}
