// @ts-nocheck
// 非同期図描画オーケストレーション（Mermaid / GitGraph / Structurizr / PlantUML、遅延読込・LKG フォールバック・可視優先スケジューリング）
import { fnv1aHash } from '../utils/hash';
import { showToast, updateStatus } from './toast';
import {
  DEFAULT_GIT_GRAPH_OPTIONS,
  mountGitGraphPlayer,
  renderMermaidGitGraphToSvg
} from '../diagram/gitgraph';
import {
  getMermaidLayout,
  prepareMermaidSource,
  setupMermaid
} from '../diagram/mermaid-config';
import { updatePannable } from '../diagram/pan-zoom';
import { applyReadableFit, postProcessSvg } from '../diagram/svg-postprocess';
import { linkSplitTerms } from './split-term-links';
import { mountStageWithHost, unmountStageLights } from './stage-host';
import { requestPageFit } from './page-fit';
import {
  createFolderStructurizrFileResolver,
  loadFolderMermaidLayoutJson,
  loadFolderWorkspaceJson
} from './folder-store';
import { state, svgCache, lkgCache, loadLibrary, runtime } from './state';
import { pickClosestDirtyBlockIndex } from './render-pipeline-plan';
import {
  applyPlantUmlInlineLayoutToEditor,
  mountCachedMermaidLayouts,
  mountMermaidLayoutForBlock
} from './render-pipeline-layout';

let mermaidRenderSeq = 0;

function mountStage(container: Element | null) {
  if (!container) return;
  mountStageWithHost(container);
}

// 長いタスクを分割してブラウザへ制御を返し、入力・スクロールの応答性を保つ（#236）
function yieldToMain(): Promise<void> {
  const sched = (window as any).scheduler;
  if (sched && typeof sched.yield === 'function') {
    return sched.yield();
  }
  return new Promise(resolve => setTimeout(resolve, 0));
}

// 残りの未描画ブロックから、現在の表示領域に最も近い 1 件の配列インデックスを返す（可視領域内を最優先）
function pickNextDirtyBlockIndex(remaining: any[], container: HTMLElement, scroller: HTMLElement | null): number {
  if (remaining.length <= 1 || !scroller) return 0;
  const vp = scroller.getBoundingClientRect();
  const vpTop = Math.max(vp.top, 0);
  const vpBottom = Math.min(vp.bottom, window.innerHeight || vp.bottom);
  if (vpBottom <= vpTop) return 0;
  const candidates = remaining.map(item => {
    const el = container.querySelector(`[data-stage-index="${item.index}"]`);
    if (!el) return null;
    const rect = el.getBoundingClientRect();
    return { rectTop: rect.top, rectBottom: rect.bottom };
  });
  return pickClosestDirtyBlockIndex(candidates, vpTop, vpBottom);
}

// target: 描画開始時の表示先コンテナ・描画世代・モード。
// 描画中にモード切替や再描画が起きた場合（世代が変わった場合）は、古い描画結果を捨てる
async function processDirtyBlocks(dirtyBlocks, target, onRerender: () => void) {
  updateStatus(`Rendering ${dirtyBlocks.length} diagrams...`, 'warning');
  const isStale = () => target.generation !== runtime.renderGeneration;

  try {
    const hasMermaid = dirtyBlocks.some(b => b.kind !== 'structurizr' && b.kind !== 'plantuml' && b.kind !== 'gitgraph');
    const hasStructurizr = dirtyBlocks.some(b => b.kind === 'structurizr');
    const hasPlantUml = dirtyBlocks.some(b => b.kind === 'plantuml');

    // Mermaid / MermaidLayout / Structurizr / PlantUML は、それぞれの図が初めて現れたときに遅延読み込みする（NFR-006, ARC-MERMAID-008）
    const [mermaidReady, _mermaidLayoutReady, structurizrReady, plantUmlReady] = await Promise.all([
      hasMermaid ? loadLibrary('mermaid') : Promise.resolve(true),
      hasMermaid ? loadLibrary('mermaidLayout') : Promise.resolve(true),
      hasStructurizr ? loadLibrary('structurizr') : Promise.resolve(true),
      hasPlantUml ? loadLibrary('plantuml') : Promise.resolve(true)
    ]);
    if (isStale()) return;

    if (hasMermaid && !mermaidReady) {
      dirtyBlocks.filter(b => b.kind !== 'structurizr' && b.kind !== 'plantuml' && b.kind !== 'gitgraph').forEach(block => {
        const vp = target.container.querySelector(`[data-stage-index="${block.index}"]`);
        if (vp) vp.innerHTML = '<div class="p-4 text-xs font-mono text-red-500 bg-red-500/10 rounded-xl">Mermaid を読み込めませんでした（ネットワークの接続を確認してください）</div>';
      });
    }
    if (hasStructurizr && !structurizrReady) {
      dirtyBlocks.filter(b => b.kind === 'structurizr').forEach(block => {
        const vp = target.container.querySelector(`[data-stage-index="${block.index}"]`);
        if (vp) vp.innerHTML = '<div class="p-4 text-xs font-mono text-red-500 bg-red-500/10 rounded-xl">Structurizr 描画エンジンを読み込めませんでした</div>';
      });
    }
    if (hasPlantUml && !plantUmlReady) {
      dirtyBlocks.filter(b => b.kind === 'plantuml').forEach(block => {
        const vp = target.container.querySelector(`[data-stage-index="${block.index}"]`);
        if (vp) vp.innerHTML = '<div class="p-4 text-xs font-mono text-red-500 bg-red-500/10 rounded-xl">PlantUML ユースケース図エンジンを読み込めませんでした</div>';
      });
    }

    const scroller = document.getElementById('preview-scroll');
    const remaining = dirtyBlocks.filter(b => {
      if (b.kind === 'structurizr') return structurizrReady;
      if (b.kind === 'plantuml') return plantUmlReady;
      if (b.kind === 'gitgraph') return true;
      return mermaidReady;
    });

    const structurizrJsonMemo = new Map();
    const mermaidLayoutJsonMemo = new Map();
    while (remaining.length > 0) {
      if (isStale()) return;
      const nextIdx = pickNextDirtyBlockIndex(remaining, target.container, scroller);
      const [block] = remaining.splice(nextIdx, 1);
      const stageViewport = target.container.querySelector(`[data-stage-index="${block.index}"]`);

      if (block.kind === 'gitgraph') {
        const lkgKey = `${block.index}-${block.modeTag}`;
        try {
          if (block.gitGraphMode === 'commands') {
            const frameEl = stageViewport ? (stageViewport.closest(`#diagram-frame-${block.index}`) as HTMLElement | null) : null;
            if (stageViewport && frameEl) {
              const opts = block.gitGraphOpts || DEFAULT_GIT_GRAPH_OPTIONS;
              const initialStep = state.gitGraphStepByIndex.get(block.index);
              const mounted = mountGitGraphPlayer({
                index: block.index,
                frameEl,
                viewportEl: stageViewport as HTMLElement,
                code: block.code,
                mainBranchName: block.gitGraphMainBranch,
                options: opts,
                isVisual: target.isVisual,
                initialStep,
                onStepChange: step => {
                  state.gitGraphStepByIndex.set(block.index, step);
                },
                postProcess: svg => postProcessSvg(svg, target.isVisual),
                onSvgMounted: (svgEl, isInitial) => {
                  applyReadableFit(svgEl, block.cacheKey);
                  mountStage(stageViewport);
                  if (target.isVisual && isInitial) {
                    linkSplitTerms(stageViewport.closest('.exhibition-slab-split'));
                    requestPageFit(stageViewport);
                  }
                  updatePannable(stageViewport);
                }
              });
              if (!mounted.ok) {
                throw new Error(mounted.error || 'No executable git commands found');
              }
            }
          } else {
            let finalSvg = svgCache.get(block.cacheKey);
            if (!finalSvg) {
              const opts = block.gitGraphOpts || DEFAULT_GIT_GRAPH_OPTIONS;
              const res = renderMermaidGitGraphToSvg(block.code, opts, target.isVisual);
              if (res.errors.length > 0 && !res.svg.includes('gitgraph-commit')) {
                throw new Error(res.errors[0]);
              }
              const withId = res.svg.replace('<svg ', `<svg id="gitgraph-render-${block.index}" `);
              finalSvg = postProcessSvg(withId, target.isVisual);
              svgCache.set(block.cacheKey, finalSvg);
            }
            lkgCache.set(lkgKey, finalSvg);
            if (stageViewport) {
              stageViewport.innerHTML = finalSvg;
              applyReadableFit(stageViewport.querySelector(':scope > svg'), block.cacheKey);
              mountStage(stageViewport);
              if (target.isVisual) {
                linkSplitTerms(stageViewport.closest('.exhibition-slab-split'));
                requestPageFit(stageViewport);
              }
              updatePannable(stageViewport);
            }
          }
        } catch (err) {
          console.error(`GitGraph render failed for block ${block.index}:`, err);
          const fallback = lkgCache.get(lkgKey);
          if (stageViewport) {
            if (fallback) {
              stageViewport.innerHTML = fallback;
              applyReadableFit(stageViewport.querySelector(':scope > svg'));
              mountStage(stageViewport);
              if (target.isVisual) {
                linkSplitTerms(stageViewport.closest('.exhibition-slab-split'));
                requestPageFit(stageViewport);
              }
              showToast('構文エラーのため直前の正常状態を表示');
            } else {
              stageViewport.innerHTML = block.gitGraphMode === 'commands'
                ? '<div class="p-4 text-xs font-mono text-red-500 bg-red-500/10 rounded-xl">構文エラー: 実行可能な git コマンドを入力してください</div>'
                : '<div class="p-4 text-xs font-mono text-red-500 bg-red-500/10 rounded-xl">構文エラー: 正しい gitGraph 記法を入力してください</div>';
            }
          }
        }
        if (remaining.length > 0) {
          await yieldToMain();
          if (isStale()) return;
        }
        continue;
      }

      if (block.kind === 'structurizr') {
        const frameEl = stageViewport ? stageViewport.closest(`#diagram-frame-${block.index}`) : null;
        if (stageViewport && frameEl && window.LucivoStructurizr) {
          const layoutCacheKey = block.layoutPath || '';
          if (!structurizrJsonMemo.has(layoutCacheKey)) {
            structurizrJsonMemo.set(layoutCacheKey, loadFolderWorkspaceJson(block.layoutPath));
          }
          const workspaceJson = await structurizrJsonMemo.get(layoutCacheKey);
          if (isStale()) return;
          const wsSalt = workspaceJson ? `:${fnv1aHash(workspaceJson)}` : '';
          await window.LucivoStructurizr.mountBlock({
            frameEl,
            viewportEl: stageViewport,
            code: block.code,
            initialViewKey: block.initialViewKey,
            workspaceJson,
            localFileResolver: createFolderStructurizrFileResolver(),
            isVisual: target.isVisual,
            onRendered: (svgEl, viewKey) => {
              if (isStale()) return;
              applyReadableFit(svgEl, `${block.cacheKey}${wsSalt}:${viewKey}`);
              mountStage(stageViewport);
              if (target.isVisual) {
                linkSplitTerms(stageViewport.closest('.exhibition-slab-split'));
                requestPageFit(stageViewport);
              }
              updatePannable(stageViewport);
            }
          });
          if (isStale()) return;
        }
        if (remaining.length > 0) {
          await yieldToMain();
          if (isStale()) return;
        }
        continue;
      }

      if (block.kind === 'plantuml') {
        const frameEl = stageViewport ? stageViewport.closest(`#diagram-frame-${block.index}`) : null;
        if (stageViewport && frameEl && window.LucivoPlantUml) {
          let externalLayoutJson: string | undefined;
          if (runtime.openedFolder && block.plantUmlKind === 'package') {
            const defaultLayoutFile = window.LucivoPlantUml.deriveLucivoLayoutFileName?.(runtime.currentFileName)
              || 'untitled.lucivo-layout.json';
            const layoutCacheKey = block.layoutPath ? `explicit:${block.layoutPath}` : `default:${defaultLayoutFile}`;
            if (!mermaidLayoutJsonMemo.has(layoutCacheKey)) {
              mermaidLayoutJsonMemo.set(
                layoutCacheKey,
                loadFolderMermaidLayoutJson(block.layoutPath, defaultLayoutFile)
              );
            }
            externalLayoutJson = await mermaidLayoutJsonMemo.get(layoutCacheKey);
            if (isStale()) return;
          }
          const isVscode = typeof __LUCIVO_CHANNEL__ !== 'undefined' && __LUCIVO_CHANNEL__ === 'vscode';
          const sessionKey = `puml:${block.index}:${fnv1aHash(block.code)}`;
          window.LucivoPlantUml.mountBlock({
            frameEl,
            viewportEl: stageViewport,
            code: block.code,
            isVisual: target.isVisual,
            diagramKind: block.plantUmlKind,
            sessionKey,
            diagramIndex: block.index,
            documentFileName: runtime.currentFileName,
            diagramId: block.diagramId,
            layoutPath: block.layoutPath,
            externalLayoutJson,
            isVscode,
            onApplyInlineMarkdown: (orig: string, next: string) => applyPlantUmlInlineLayoutToEditor(orig, next, onRerender),
            onSvgMutated: (updatedSvg: SVGSVGElement) => {
              applyReadableFit(updatedSvg, null);
              if (target.isVisual) {
                unmountStageLights(stageViewport);
                mountStage(stageViewport);
                linkSplitTerms(stageViewport.closest('.exhibition-slab-split'));
                requestPageFit(stageViewport);
              }
              updatePannable(stageViewport);
            },
            onRendered: svgEl => {
              if (isStale()) return;
              applyReadableFit(svgEl, block.cacheKey);
              mountStage(stageViewport);
              if (target.isVisual) {
                linkSplitTerms(stageViewport.closest('.exhibition-slab-split'));
                requestPageFit(stageViewport);
              }
              updatePannable(stageViewport);
            }
          });
        }
        if (remaining.length > 0) {
          await yieldToMain();
          if (isStale()) return;
        }
        continue;
      }

      const renderId = `mermaid-render-${block.index}-${++mermaidRenderSeq}`;
      const lkgKey = `${block.index}-${block.modeTag}`;
      try {
        let externalLayoutJson: string | undefined;
        if (runtime.openedFolder) {
          const defaultLayoutFile = window.LucivoMermaidLayout?.deriveLucivoLayoutFileName?.(runtime.currentFileName)
            || 'untitled.lucivo-layout.json';
          const layoutCacheKey = block.layoutPath ? `explicit:${block.layoutPath}` : `default:${defaultLayoutFile}`;
          if (!mermaidLayoutJsonMemo.has(layoutCacheKey)) {
            mermaidLayoutJsonMemo.set(
              layoutCacheKey,
              loadFolderMermaidLayoutJson(block.layoutPath, defaultLayoutFile)
            );
          }
          externalLayoutJson = await mermaidLayoutJsonMemo.get(layoutCacheKey);
          if (isStale()) return;
        }
        let finalSvg = svgCache.get(block.cacheKey);
        if (!finalSvg) {
          setupMermaid(target.isVisual, block.curve || 'smooth', getMermaidLayout(block.code, block.curve), block.code);
          const { svg } = await mermaid.render(renderId, prepareMermaidSource(block.code));
          if (isStale()) return;
          finalSvg = postProcessSvg(svg, target.isVisual);
          svgCache.set(block.cacheKey, finalSvg);
        }
        lkgCache.set(lkgKey, finalSvg);

        if (stageViewport) {
          stageViewport.innerHTML = finalSvg;
          applyReadableFit(stageViewport.querySelector(':scope > svg'), block.cacheKey);
          mountMermaidLayoutForBlock(stageViewport as HTMLElement, block, target.isVisual, externalLayoutJson, onRerender);
          mountStage(stageViewport);
          if (target.isVisual) {
            linkSplitTerms(stageViewport.closest('.exhibition-slab-split'));
            requestPageFit(stageViewport);
          }
          updatePannable(stageViewport);
        }
      } catch (err) {
        // Mermaid が描画のために body に置いた一時的な要素が残っていれば消す（DD-MERMAID-030）
        document.getElementById(`d${renderId}`)?.remove();
        console.error(`Mermaid render failed for block ${block.index}:`, err);
        if (isStale()) return;
        const fallback = lkgCache.get(lkgKey);
        if (stageViewport) {
          if (fallback) {
            stageViewport.innerHTML = fallback;
            applyReadableFit(stageViewport.querySelector(':scope > svg'));
            mountStage(stageViewport);
            if (target.isVisual) {
              linkSplitTerms(stageViewport.closest('.exhibition-slab-split'));
              requestPageFit(stageViewport);
            }
            showToast('構文エラーのため直前の正常状態を表示');
          } else {
            stageViewport.innerHTML = `<div class="p-4 text-xs font-mono text-red-500 bg-red-500/10 rounded-xl">構文エラー: 正しいMermaid記法を入力してください</div>`;
          }
        }
      }
      if (remaining.length > 0) {
        await yieldToMain();
        if (isStale()) return;
      }
    }
  } finally {
    if (runtime.stdPendingGeneration === target.generation) runtime.stdPendingGeneration = 0;
    if (runtime.visPendingGeneration === target.generation) runtime.visPendingGeneration = 0;
    if (!isStale()) {
      updateStatus(`• All Diagrams Verified`, 'success');
    }
  }
}

// 描画コミット後の図レイアウト適用と非同期図描画の起動
export function scheduleDiagramHydration(params: {
  cachedKeys: Map<number, string>;
  mermaidBlocks: any[];
  dirtyBlocks: any[];
  activeContainer: HTMLElement;
  generation: number;
  isVisual: boolean;
  onRerender: () => void;
}) {
  const { cachedKeys, mermaidBlocks, dirtyBlocks, activeContainer, generation, isVisual, onRerender } = params;

  mountCachedMermaidLayouts(cachedKeys, mermaidBlocks, activeContainer, isVisual, generation, onRerender);

  if (dirtyBlocks.length > 0) {
    runtime.stdPendingGeneration = isVisual ? 0 : generation;
    runtime.visPendingGeneration = isVisual ? generation : 0;
    processDirtyBlocks(dirtyBlocks, { container: activeContainer, generation, isVisual }, onRerender);
  } else {
    runtime.stdPendingGeneration = 0;
    runtime.visPendingGeneration = 0;
    updateStatus(`• ${mermaidBlocks.length}/${mermaidBlocks.length} Diagrams Ready`, 'success');
  }
}
