// @ts-nocheck
// 図ビューポート操作イベント・SVG/PNG 書き出し・Expand モーダル起動（FR-PLANTUML-004, DD-PLANTUML-015, DD-MERMAID-064, DD-MERMAID-071, DD-MERMAID-086）
import { downloadBlob } from '../utils/download';
import { t } from '../i18n';
import { showToast } from './toast';
import { setEditorReadOnly } from './document-session';
import { convertPlantUmlSequenceToMermaid } from '../diagram/plantuml/sequence-converter';
import { DEFAULT_GIT_GRAPH_OPTIONS } from '../diagram/gitgraph';
import { getDiagramSpec } from '../diagram/mermaid-config';
import {
  bindDiagramPanZoom,
  clearDiagramZoom,
  updatePannable
} from '../diagram/pan-zoom';
import { setScaleMode, type ScaleAction } from '../diagram/scale-mode';
import { updateSlabSplit } from '../diagram/svg-postprocess';
import { mountStageLights } from './stage-host';
import { setModalOpen, state, runtime } from './state';
import { replacePlantUmlSequenceBlockByHash } from './render-pipeline-plan';

/* ==========================================================================
   ビューポート操作イベント
   ========================================================================== */
function serializeDiagramSvgForExport(svgEl: SVGElement): string {
  if (
    svgEl.classList.contains('lucivo-c4-svg')
    && window.LucivoStructurizr
    && typeof window.LucivoStructurizr.serializeExportSvg === 'function'
  ) {
    return window.LucivoStructurizr.serializeExportSvg(svgEl);
  }
  if (
    svgEl.classList.contains('lucivo-puml-svg')
    && window.LucivoPlantUml
    && typeof window.LucivoPlantUml.serializeExportSvg === 'function'
  ) {
    return window.LucivoPlantUml.serializeExportSvg(svgEl);
  }
  return new XMLSerializer().serializeToString(svgEl);
}

function formatDiagramIndex(idx: string | null | undefined): string {
  const n = Number.parseInt(String(idx ?? ''), 10);
  return String(Number.isFinite(n) && n >= 0 ? n + 1 : 1).padStart(2, '0');
}

export function downloadDiagramPng(svgEl: SVGElement, idx: string) {
  const svgData = serializeDiagramSvgForExport(svgEl);
  const svgBlob = new Blob([svgData], { type: 'image/svg+xml;charset=utf-8' });
  const URLObj = window.URL || window.webkitURL || window;
  const blobURL = URLObj.createObjectURL(svgBlob);
  const image = new Image();

  image.onload = () => {
    try {
      const canvas = document.createElement('canvas');
      const scale = 2;
      const bbox = svgEl.getBoundingClientRect();
      canvas.width = (bbox.width || 800) * scale;
      canvas.height = (bbox.height || 600) * scale;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.fillStyle = state.appearance === 'dark' ? getDiagramSpec(state.isVisualMode).canvasBg : '#FFFFFF';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
      const num = formatDiagramIndex(idx);
      canvas.toBlob(blob => {
        if (!blob) return;
        const dlUrl = URLObj.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = dlUrl;
        a.download = `diagram-${num}.png`;
        a.click();
        URLObj.revokeObjectURL(dlUrl);
        showToast(`Diagram ${num} PNG (高解像度) をダウンロード`);
      });
    } finally {
      URLObj.revokeObjectURL(blobURL);
    }
  };
  image.onerror = () => {
    URLObj.revokeObjectURL(blobURL);
  };
  image.src = blobURL;
}

function applyZoomModalSvgMetrics(zoomSvg: SVGSVGElement | null, zoomCanvas: HTMLElement) {
  const viewBox = zoomSvg && zoomSvg.viewBox && zoomSvg.viewBox.baseVal;
  if (viewBox && Number.isFinite(viewBox.width) && Number.isFinite(viewBox.height) && viewBox.width > 0 && viewBox.height > 0) {
    // safe-div: viewBox.height は直前で正の有限値であることを検証済み
    zoomSvg.style.setProperty('--fit-aspect', (viewBox.width / viewBox.height).toFixed(4));
    zoomSvg.style.setProperty('--natural-width', `${Math.ceil(viewBox.width)}px`);
  }
  setScaleMode(zoomCanvas, document.getElementById('zoom-scale-picker'), 'scale-fit');
}

// scope: 新規にバインドする範囲、rootContainer: 表示中の全体コンテナ
export function bindViewportInteractionsWithRerender(
  scope,
  rootContainer = scope,
  onRerender: () => void = () => runtime.renderApp()
) {
  bindDiagramPanZoom(scope);

  // PlantUML シーケンス図 → Mermaid 変換ボタン（FR-PLANTUML-004, DD-PLANTUML-015）
  scope.querySelectorAll('.lucivo-puml-convert-btn').forEach(btn => {
    btn.onclick = () => {
      const targetHash = btn.getAttribute('data-puml-seq-hash') || '';
      const editor = document.getElementById('markdown-editor') as HTMLTextAreaElement | null;
      if (!editor || !targetHash) return;

      if (editor.readOnly) {
        const ok = window.confirm(t('render.plantumlConvertConfirmEdit'));
        if (!ok) return;
        setEditorReadOnly(false);
      }

      const src = editor.value;
      const { replaced, nextSrc } = replacePlantUmlSequenceBlockByHash(
        src,
        targetHash,
        convertPlantUmlSequenceToMermaid
      );

      if (replaced && nextSrc !== src) {
        editor.value = nextSrc;
        onRerender();
        showToast(t('render.plantumlConvertedToast'));
      }
    };
  });

  // 矢印の形状を選ぶと、その図だけキャッシュのキーが変わり、描き直される（DD-MERMAID-086）
  scope.querySelectorAll('.edge-curve-btn').forEach(btn => {
    btn.onclick = () => {
      state.curveByIndex.set(parseInt(btn.getAttribute('data-index'), 10), btn.getAttribute('data-curve'));
      onRerender();
    };
  });

  // Git グラフの HEAD / コミット ID / 孤立コミット表示切替（#561, #562）
  scope.querySelectorAll('.gitgraph-opt-btn').forEach(btn => {
    btn.onclick = () => {
      const idx = parseInt(btn.getAttribute('data-index'), 10);
      const optKey = btn.getAttribute('data-gitgraph-opt');
      const prev = state.gitGraphOptsByIndex.get(idx) || DEFAULT_GIT_GRAPH_OPTIONS;
      const next = { ...prev };
      if (optKey === 'head') next.showHead = !prev.showHead;
      if (optKey === 'id') next.showCommitId = !prev.showCommitId;
      if (optKey === 'orphan') next.showOrphans = !(prev.showOrphans !== false);
      state.gitGraphOptsByIndex.set(idx, next);
      onRerender();
    };
  });

  scope.querySelectorAll('.scale-btn').forEach(btn => {
    btn.onclick = () => {
      const idx = btn.getAttribute('data-index');
      const action = btn.getAttribute('data-action');
      const vp = rootContainer.querySelector(`[data-stage-index="${idx}"]`);
      const frame = btn.closest(`#diagram-frame-${idx}`);
      if (!vp || !frame) return;

      // Ctrl + ホイールで変えた倍率（DD-MERMAID-071）は、倍率を選んだら解除する
      clearDiagramZoom(vp);
      setScaleMode(vp, frame.querySelector('.scale-picker'), action as ScaleAction);
      updateSlabSplit(vp.closest('.exhibition-slab-split'));
      updatePannable(vp);
    };
  });

  scope.querySelectorAll('[data-action="svg"]').forEach(btn => {
    btn.onclick = () => {
      const idx = btn.getAttribute('data-index');
      const vp = rootContainer.querySelector(`[data-stage-index="${idx}"]`);
      const svgEl = vp && vp.querySelector('svg');
      if (!svgEl) return;
      const svgOut = serializeDiagramSvgForExport(svgEl);
      const num = formatDiagramIndex(idx);
      downloadBlob(svgOut, `diagram-${num}.svg`, 'image/svg+xml');
      showToast(`Diagram ${num} SVGをダウンロード`);
    };
  });

  scope.querySelectorAll('[data-action="png"]').forEach(btn => {
    btn.onclick = () => {
      const idx = btn.getAttribute('data-index');
      const vp = rootContainer.querySelector(`[data-stage-index="${idx}"]`);
      const svgEl = vp && vp.querySelector('svg');
      if (svgEl) downloadDiagramPng(svgEl, idx);
    };
  });

  scope.querySelectorAll('[data-action="zoom"]').forEach(btn => {
    btn.onclick = () => {
      const idx = btn.getAttribute('data-index');
      const vp = rootContainer.querySelector(`[data-stage-index="${idx}"]`);
      const frame = btn.closest(`#diagram-frame-${idx}`);
      const svgEl = vp && vp.querySelector('svg');
      if (!svgEl) return;

      const zoomCanvas = document.getElementById('zoom-canvas');
      const zoomC4Bar = document.getElementById('zoom-c4-bar');
      const c4Ctrl = (frame && window.LucivoStructurizr && typeof window.LucivoStructurizr.getControllerForFrame === 'function')
        ? window.LucivoStructurizr.getControllerForFrame(frame)
        : null;

      if (c4Ctrl && zoomC4Bar) {
        setModalOpen('zoom-modal', true);
        const zoomViewport = document.getElementById('zoom-viewport');
        zoomViewport.scrollTop = 0;
        zoomViewport.scrollLeft = 0;
        void c4Ctrl.mountExpandModalBar(zoomC4Bar, zoomCanvas, (zoomSvg: SVGSVGElement) => {
          applyZoomModalSvgMetrics(zoomSvg, zoomCanvas);
        });
        return;
      }

      const mermaidCtrl = (frame && window.LucivoMermaidLayout && typeof window.LucivoMermaidLayout.getControllerForFrame === 'function')
        ? window.LucivoMermaidLayout.getControllerForFrame(frame)
        : null;
      const plantUmlCtrl = (!mermaidCtrl && frame && window.LucivoPlantUml && typeof window.LucivoPlantUml.getControllerForFrame === 'function')
        ? window.LucivoPlantUml.getControllerForFrame(frame)
        : null;
      const manualCtrl = mermaidCtrl || plantUmlCtrl;
      if (manualCtrl && zoomC4Bar) {
        setModalOpen('zoom-modal', true);
        const zoomViewport = document.getElementById('zoom-viewport');
        zoomViewport.scrollTop = 0;
        zoomViewport.scrollLeft = 0;
        manualCtrl.mountExpandModal(zoomC4Bar, zoomCanvas, (zoomSvg: SVGSVGElement) => {
          applyZoomModalSvgMetrics(zoomSvg, zoomCanvas);
        });
        mountStageLights(zoomCanvas);
        return;
      }

      if (zoomC4Bar) {
        zoomC4Bar.innerHTML = '';
        zoomC4Bar.classList.add('hidden');
      }
      zoomCanvas.innerHTML = svgEl.outerHTML;
      // Expand の画面も、図のカードと同じ倍率の部品で切り替える。開いたときは Fit（DD-MERMAID-064）
      applyZoomModalSvgMetrics(zoomCanvas.querySelector('svg'), zoomCanvas);
      setModalOpen('zoom-modal', true);
      const zoomViewport = document.getElementById('zoom-viewport');
      zoomViewport.scrollTop = 0;
      zoomViewport.scrollLeft = 0;
      mountStageLights(zoomCanvas);
    };
  });
}
