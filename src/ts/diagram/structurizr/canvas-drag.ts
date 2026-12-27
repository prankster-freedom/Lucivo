/* ==========================================================================
   Structurizr SVG キャンバス上の要素ドラッグ操作（ARC-STRUCTURIZR-008, DD-STRUCTURIZR-023）
   ・.c4-node（.c4-drilldown-badge 除外）の左ボタンドラッグを捕捉し pan-zoom.ts と分離
   ・getScreenCTM() 逆変換により Fit / Ctrl+ホイール / Visual 版面縮尺すべてに追従
   ・移動 4px 以下はドリルダウン用 click / dblclick をそのまま通す
   ========================================================================== */
import { safeDiv, safePositiveDiv } from '../../utils/safe-math';
import type { Point, ResolvedView, StructurizrStyles, ViewLayout } from './types';
import { moveNodeInViewLayout } from './layout/manual-geometry';

export const C4_DRAG_THRESHOLD_PX = 4;

export interface StructurizrCanvasDragCallbacks {
  getView: () => ResolvedView;
  getLayout: () => ViewLayout | undefined;
  getStyles?: () => StructurizrStyles | undefined;
  onDragPreview: (layout: ViewLayout, draggingElementId: string) => void;
  onDragCommit: (layout: ViewLayout) => void;
}

/**
 * 画面上の client 座標差分を SVG viewBox 内の論理座標差分へ変換する。
 * CSS transform: scale()（Visual モード版面縮尺）やズーム倍率を正確に吸収する。
 */
export function clientDeltaToSvgDelta(
  svgEl: SVGSVGElement,
  startClient: Point,
  currentClient: Point
): Point {
  try {
    const ctm = svgEl.getScreenCTM();
    if (ctm) {
      const det = ctm.a * ctm.d - ctm.b * ctm.c;
      if (Math.abs(det) > 1e-8) {
        const dxClient = currentClient.x - startClient.x;
        const dyClient = currentClient.y - startClient.y;
        return {
          x: safeDiv(ctm.d * dxClient - ctm.c * dyClient, det, 0),
          y: safeDiv(-ctm.b * dxClient + ctm.a * dyClient, det, 0)
        };
      }
    }
  } catch {
    // getScreenCTM 非対応環境では viewBox / getBoundingClientRect 比へフォールバック
  }

  const rect = svgEl.getBoundingClientRect();
  const vb = svgEl.viewBox?.baseVal;
  const scaleX = vb && vb.width > 0 ? safePositiveDiv(vb.width, rect.width, 1) : 1;
  const scaleY = vb && vb.height > 0 ? safePositiveDiv(vb.height, rect.height, 1) : 1;
  return {
    x: (currentClient.x - startClient.x) * scaleX,
    y: (currentClient.y - startClient.y) * scaleY
  };
}

function isStagePresentationActive(svgEl: SVGSVGElement): boolean {
  if (typeof document === 'undefined') return false;
  return document.body.classList.contains('stage-active') || Boolean(svgEl.closest('#stage-overlay'));
}

export function bindStructurizrCanvasDrag(
  svgEl: SVGSVGElement,
  callbacks: StructurizrCanvasDragCallbacks
): void {
  if (svgEl.getAttribute('data-c4-drag-bound') === '1') {
    return;
  }
  svgEl.setAttribute('data-c4-drag-bound', '1');

  svgEl.addEventListener('pointerdown', (downEvent: PointerEvent) => {
    if (downEvent.button !== 0 || downEvent.pointerType === 'touch') return;
    if (isStagePresentationActive(svgEl)) return;

    const target = downEvent.target as Element | null;
    if (!target || target.closest('.c4-drilldown-badge, a, button')) return;

    const nodeGroup = target.closest('.c4-node[data-element-id]');
    const elementId = nodeGroup?.getAttribute('data-element-id');
    if (!elementId) return;

    const startLayout = callbacks.getLayout();
    const startRect = startLayout?.nodes[elementId];
    if (!startLayout || !startRect) return;

    const view = callbacks.getView();
    // pan-zoom.ts（document の pointerdown）によるビューポートスクロールパンと競合させない。
    // 未移動時の click / dblclick（ドリルダウン）の target が svgEl へリターゲットされないよう、
    // setPointerCapture は閾値超過（moved = true）時点で初めて設定する。
    downEvent.stopPropagation();

    const pointerId = downEvent.pointerId;
    const startClient: Point = { x: downEvent.clientX, y: downEvent.clientY };
    const startPos: Point = { x: startRect.x, y: startRect.y };
    const minDims = { width: startLayout.width, height: startLayout.height };
    let moved = false;
    let latestClient: Point = startClient;
    let latestLayout: ViewLayout = startLayout;
    let rafId: number | null = null;

    const computeCurrentLayout = (clientPt: Point): ViewLayout => {
      const delta = clientDeltaToSvgDelta(svgEl, startClient, clientPt);
      return moveNodeInViewLayout(
        view,
        startLayout,
        elementId,
        { x: startPos.x + delta.x, y: startPos.y + delta.y },
        minDims,
        callbacks.getStyles?.()
      );
    };

    const flushPreview = () => {
      rafId = null;
      if (!moved) return;
      latestLayout = computeCurrentLayout(latestClient);
      callbacks.onDragPreview(latestLayout, elementId);
    };

    const onPointerMove = (moveEvent: PointerEvent) => {
      if (moveEvent.pointerId !== pointerId) return;
      latestClient = { x: moveEvent.clientX, y: moveEvent.clientY };
      if (!moved) {
        const dist = Math.hypot(latestClient.x - startClient.x, latestClient.y - startClient.y);
        if (dist <= C4_DRAG_THRESHOLD_PX) return;
        moved = true;
        svgEl.classList.add('is-c4-dragging');
        if (typeof svgEl.setPointerCapture === 'function') {
          try {
            svgEl.setPointerCapture(pointerId);
          } catch {
            // 合成イベントで pointerId が未登録の場合は無視
          }
        }
      }
      moveEvent.preventDefault();
      if (rafId === null) {
        rafId = requestAnimationFrame(flushPreview);
      }
    };

    const finishDrag = (endEvent: PointerEvent, cancelled: boolean) => {
      if (endEvent.pointerId !== pointerId) return;
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
      svgEl.classList.remove('is-c4-dragging');
      if (typeof svgEl.hasPointerCapture === 'function' && svgEl.hasPointerCapture(pointerId)) {
        try {
          svgEl.releasePointerCapture(pointerId);
        } catch {
          // ignore
        }
      }
      document.removeEventListener('pointermove', onPointerMove);
      document.removeEventListener('pointerup', onPointerUp);
      document.removeEventListener('pointercancel', onPointerCancel);

      if (!moved) {
        return;
      }

      const swallowClick = (ev: MouseEvent) => {
        ev.stopPropagation();
        ev.preventDefault();
      };
      window.addEventListener('click', swallowClick, { capture: true, once: true });
      setTimeout(() => window.removeEventListener('click', swallowClick, { capture: true }), 0);

      if (cancelled) {
        callbacks.onDragPreview(startLayout, '');
        return;
      }
      latestClient = { x: endEvent.clientX, y: endEvent.clientY };
      latestLayout = computeCurrentLayout(latestClient);
      callbacks.onDragCommit(latestLayout);
    };

    const onPointerUp = (ev: PointerEvent) => finishDrag(ev, false);
    const onPointerCancel = (ev: PointerEvent) => finishDrag(ev, true);

    document.addEventListener('pointermove', onPointerMove);
    document.addEventListener('pointerup', onPointerUp);
    document.addEventListener('pointercancel', onPointerCancel);
  });
}
