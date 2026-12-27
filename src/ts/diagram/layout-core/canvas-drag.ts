/* ==========================================================================
   汎用 SVG キャンバス要素ドラッグ（ARC-MERMAID-008, DD-MERMAID-102, DTP-007）
   ・[data-lucivo-node-id]（単一ノード）と [data-lucivo-cluster-drag]（クラスター見出し）を捕捉
   ・stopPropagation() により pan-zoom.ts の背景パン操作と分離
   ・4px 閾値・getScreenCTM() 逆変換・ステージ発表中無効化
   ========================================================================== */
import type { Point } from './types';

export const CANVAS_DRAG_THRESHOLD_PX = 4;

export interface CanvasDragTarget {
  kind: 'node' | 'cluster' | 'edge' | 'edge-handle';
  id: string;
  waypointIndex?: number;
}

export interface GenericCanvasDragCallbacks {
  resolveTarget: (eventTarget: Element) => CanvasDragTarget | null;
  onDragStart?: (target: CanvasDragTarget, startSvg: Point) => void;
  onDragMove: (target: CanvasDragTarget, deltaSvg: Point) => void;
  onDragCommit: (target: CanvasDragTarget, deltaSvg: Point) => void;
  onDragCancel?: (target: CanvasDragTarget) => void;
}

export function clientPointToSvgPoint(svgEl: SVGSVGElement, clientPt: Point): Point {
  try {
    const ctm = svgEl.getScreenCTM();
    if (ctm) {
      const det = ctm.a * ctm.d - ctm.b * ctm.c;
      if (Math.abs(det) > 1e-8) {
        const dx = clientPt.x - ctm.e;
        const dy = clientPt.y - ctm.f;
        return {
          // safe-div: 直前の Math.abs(det) > 1e-8 で非ゼロを確認済み
          x: (ctm.d * dx - ctm.c * dy) / det,
          // safe-div: 直前の Math.abs(det) > 1e-8 で非ゼロを確認済み
          y: (-ctm.b * dx + ctm.a * dy) / det
        };
      }
    }
  } catch {
    // getScreenCTM 非対応環境では viewBox / getBoundingClientRect 比へフォールバック
  }

  const rect = svgEl.getBoundingClientRect();
  const vb = svgEl.viewBox?.baseVal;
  const vbX = vb ? vb.x : 0;
  const vbY = vb ? vb.y : 0;
  // safe-div: 同一式の rect.width > 0 で正値を確認済み
  const scaleX = rect.width > 0 && vb && vb.width > 0 ? vb.width / rect.width : 1;
  // safe-div: 同一式の rect.height > 0 で正値を確認済み
  const scaleY = rect.height > 0 && vb && vb.height > 0 ? vb.height / rect.height : 1;
  return {
    x: vbX + (clientPt.x - rect.left) * scaleX,
    y: vbY + (clientPt.y - rect.top) * scaleY
  };
}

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
          // safe-div: 直前の Math.abs(det) > 1e-8 で非ゼロを確認済み
          x: (ctm.d * dxClient - ctm.c * dyClient) / det,
          // safe-div: 直前の Math.abs(det) > 1e-8 で非ゼロを確認済み
          y: (-ctm.b * dxClient + ctm.a * dyClient) / det
        };
      }
    }
  } catch {
    // getScreenCTM 非対応環境では viewBox / getBoundingClientRect 比へフォールバック
  }

  const rect = svgEl.getBoundingClientRect();
  const vb = svgEl.viewBox?.baseVal;
  // safe-div: 同一式の rect.width > 0 で正値を確認済み
  const scaleX = rect.width > 0 && vb && vb.width > 0 ? vb.width / rect.width : 1;
  // safe-div: 同一式の rect.height > 0 で正値を確認済み
  const scaleY = rect.height > 0 && vb && vb.height > 0 ? vb.height / rect.height : 1;
  return {
    x: (currentClient.x - startClient.x) * scaleX,
    y: (currentClient.y - startClient.y) * scaleY
  };
}

function isPresentationActive(svgEl: SVGSVGElement): boolean {
  if (typeof document === 'undefined') return false;
  return document.documentElement.classList.contains('is-stage-show')
    || document.body.classList.contains('stage-active')
    || Boolean(svgEl.closest('#stage-overlay'));
}

export function bindGenericCanvasDrag(
  svgEl: SVGSVGElement,
  callbacks: GenericCanvasDragCallbacks
): void {
  if (svgEl.getAttribute('data-lucivo-drag-bound') === '1') return;
  svgEl.setAttribute('data-lucivo-drag-bound', '1');

  svgEl.addEventListener('pointerdown', (downEvent: PointerEvent) => {
    if (downEvent.button !== 0 || downEvent.pointerType === 'touch') return;
    if (isPresentationActive(svgEl)) return;

    const rawTarget = downEvent.target as Element | null;
    if (!rawTarget || rawTarget.closest('a, button, input, select')) return;

    const dragTarget = callbacks.resolveTarget(rawTarget);
    if (!dragTarget) return;

    // 背景パン（pan-zoom.ts）との競合を防止
    downEvent.stopPropagation();

    const pointerId = downEvent.pointerId;
    const startClient: Point = { x: downEvent.clientX, y: downEvent.clientY };
    let latestClient: Point = startClient;
    let moved = false;
    let rafId: number | null = null;

    const flushPreview = () => {
      rafId = null;
      if (!moved) return;
      const delta = clientDeltaToSvgDelta(svgEl, startClient, latestClient);
      callbacks.onDragMove(dragTarget, delta);
    };

    const onPointerMove = (moveEvent: PointerEvent) => {
      if (moveEvent.pointerId !== pointerId) return;
      latestClient = { x: moveEvent.clientX, y: moveEvent.clientY };
      if (!moved) {
        const dist = Math.hypot(latestClient.x - startClient.x, latestClient.y - startClient.y);
        if (dist <= CANVAS_DRAG_THRESHOLD_PX) return;
        moved = true;
        svgEl.classList.add('is-lucivo-dragging');
        callbacks.onDragStart?.(dragTarget, clientPointToSvgPoint(svgEl, startClient));
        if (typeof svgEl.setPointerCapture === 'function') {
          try {
            svgEl.setPointerCapture(pointerId);
          } catch {
            // 合成イベント時は無視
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
      svgEl.classList.remove('is-lucivo-dragging');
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

      if (!moved) return;

      const swallowClick = (ev: MouseEvent) => {
        ev.stopPropagation();
        ev.preventDefault();
      };
      window.addEventListener('click', swallowClick, { capture: true, once: true });
      setTimeout(() => window.removeEventListener('click', swallowClick, { capture: true }), 0);

      if (cancelled) {
        callbacks.onDragCancel?.(dragTarget);
        return;
      }
      latestClient = { x: endEvent.clientX, y: endEvent.clientY };
      const finalDelta = clientDeltaToSvgDelta(svgEl, startClient, latestClient);
      callbacks.onDragCommit(dragTarget, finalDelta);
    };

    const onPointerUp = (ev: PointerEvent) => finishDrag(ev, false);
    const onPointerCancel = (ev: PointerEvent) => finishDrag(ev, true);

    document.addEventListener('pointermove', onPointerMove);
    document.addEventListener('pointerup', onPointerUp);
    document.addEventListener('pointercancel', onPointerCancel);
  });
}
