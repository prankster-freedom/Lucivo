/* ==========================================================================
   Git コマンド列 ステップ再生・SVG 差分アニメーションコントローラ（Phase 2: #562）
   - レイアウト固定（computeGitGraphLayoutHints）によりステップ送り時のガタつきを防止
   - Web Animations API（FLIP 方式）でポインタ移動・新規コミット・エッジ伸長・孤立化を補間
   ========================================================================== */
import { escapeHtml } from '../../utils/escape';
import { safeMod, safePositiveDiv } from '../../utils/safe-math';
import { t } from '../../i18n';
import { evaluateGitCommandSnapshots, parseGitCommands } from './command-parser';
import { computeGitGraphLayoutHints, renderGitGraphSvg, resolveGitGraphPalette } from './renderer';
import type { GitGraphDisplayOptions } from './types';

interface SvgAnimSnapshot {
  commits: Map<string, { orphan: boolean; x: number; y: number }>;
  edges: Set<string>;
  cherries: Set<string>;
  refs: Map<string, { x: number; y: number }>;
  head: { x: number; y: number } | null;
  tags: Set<string>;
}

const SPEED_OPTIONS = [1, 1.5, 2, 0.5];
const BASE_INTERVAL_MS = 1200;

const activeDisposers = new Map<number, () => void>();

export function disposeGitGraphPlayer(index: number): void {
  const dispose = activeDisposers.get(index);
  if (dispose) {
    dispose();
    activeDisposers.delete(index);
  }
}

export function disposeAllGitGraphPlayers(): void {
  for (const dispose of activeDisposers.values()) {
    dispose();
  }
  activeDisposers.clear();
}

function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined'
    && typeof window.matchMedia === 'function'
    && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function captureSvgSnapshot(svg: SVGElement | null): SvgAnimSnapshot | null {
  if (!svg) return null;
  const commits = new Map<string, { orphan: boolean; x: number; y: number }>();
  svg.querySelectorAll('.gitgraph-commit').forEach(el => {
    const id = el.getAttribute('data-commit-id');
    const x = parseFloat(el.getAttribute('data-cx') || '');
    const y = parseFloat(el.getAttribute('data-cy') || '');
    if (id) {
      commits.set(id, {
        orphan: el.getAttribute('data-orphan') === '1',
        x: Number.isFinite(x) ? x : 0,
        y: Number.isFinite(y) ? y : 0
      });
    }
  });

  const edges = new Set<string>();
  svg.querySelectorAll('.gitgraph-edge').forEach(el => {
    const k = el.getAttribute('data-edge-key');
    if (k) edges.add(k);
  });

  const cherries = new Set<string>();
  svg.querySelectorAll('.gitgraph-cherry-edge').forEach(el => {
    const k = el.getAttribute('data-cherry-key');
    if (k) cherries.add(k);
  });

  const refs = new Map<string, { x: number; y: number }>();
  svg.querySelectorAll('.gitgraph-ref').forEach(el => {
    const name = el.getAttribute('data-ref-name');
    const x = parseFloat(el.getAttribute('data-anchor-x') || '');
    const y = parseFloat(el.getAttribute('data-center-y') || '');
    if (name && Number.isFinite(x) && Number.isFinite(y)) {
      refs.set(name, { x, y });
    }
  });

  let head: { x: number; y: number } | null = null;
  const headEl = svg.querySelector('.gitgraph-head');
  if (headEl) {
    const x = parseFloat(headEl.getAttribute('data-head-x') || '');
    const y = parseFloat(headEl.getAttribute('data-head-y') || '');
    if (Number.isFinite(x) && Number.isFinite(y)) {
      head = { x, y };
    }
  }

  const tags = new Set<string>();
  svg.querySelectorAll('.gitgraph-tag-badge').forEach(el => {
    const k = el.getAttribute('data-tag-key');
    if (k) tags.add(k);
  });

  return { commits, edges, cherries, refs, head, tags };
}

function safeAnimate(
  el: Element,
  keyframes: Keyframe[],
  options: KeyframeAnimationOptions
): void {
  const animatable = el as Element & { animate?: (kf: Keyframe[], opts: KeyframeAnimationOptions) => Animation };
  if (typeof animatable.animate !== 'function') return;
  try {
    animatable.animate(keyframes, options);
  } catch {
    // テスト環境等で Web Animations API が制限される場合は無視
  }
}

function animateSvgTransition(prev: SvgAnimSnapshot | null, svg: SVGElement | null): void {
  if (!prev || !svg || prefersReducedMotion()) return;

  const easeSpring = 'cubic-bezier(0.22, 1, 0.36, 1)';
  const movedRefs = new Set<string>();

  // 1. コミットノード（新規ポップイン／トラック移動スライド／孤立フェード）
  svg.querySelectorAll('.gitgraph-commit').forEach(el => {
    const id = el.getAttribute('data-commit-id');
    if (!id) return;
    const nowOrphan = el.getAttribute('data-orphan') === '1';
    const cx = parseFloat(el.getAttribute('data-cx') || '0');
    const cy = parseFloat(el.getAttribute('data-cy') || '0');
    const prevCommit = prev.commits.get(id);
    if (!prevCommit) {
      (el as SVGElement).style.transformOrigin = `${cx}px ${cy}px`;
      safeAnimate(
        el,
        [
          { opacity: 0, transform: 'scale(0.35)' },
          { opacity: nowOrphan ? 0.42 : 1, transform: 'scale(1)' }
        ],
        { duration: 320, easing: easeSpring }
      );
    } else {
      const dx = prevCommit.x - cx;
      const dy = prevCommit.y - cy;
      if (Math.abs(dx) > 0.5 || Math.abs(dy) > 0.5) {
        safeAnimate(
          el,
          [
            { transform: `translate(${dx}px, ${dy}px)` },
            { transform: 'translate(0px, 0px)' }
          ],
          { duration: 320, easing: easeSpring }
        );
      }
      if (!prevCommit.orphan && nowOrphan) {
        safeAnimate(el, [{ opacity: 1 }, { opacity: 0.42 }], { duration: 380, easing: 'ease-out' });
      } else if (prevCommit.orphan && !nowOrphan) {
        safeAnimate(el, [{ opacity: 0.42 }, { opacity: 1 }], { duration: 320, easing: 'ease-out' });
      }
    }
  });

  // 2. DAG エッジ（新規エッジを親→子へ伸長描画）
  svg.querySelectorAll('.gitgraph-edge').forEach(el => {
    const k = el.getAttribute('data-edge-key');
    if (!k || prev.edges.has(k)) return;
    const isOrphan = el.getAttribute('data-orphan') === '1';
    const targetOpacity = isOrphan ? 0.35 : 0.9;
    const pathEl = el as SVGPathElement;
    if (!isOrphan && typeof pathEl.getTotalLength === 'function') {
      try {
        const len = pathEl.getTotalLength();
        if (Number.isFinite(len) && len > 0) {
          safeAnimate(
            pathEl,
            [
              { strokeDasharray: `${len} ${len}`, strokeDashoffset: len, opacity: 0.2 },
              { strokeDasharray: `${len} ${len}`, strokeDashoffset: 0, opacity: targetOpacity }
            ],
            { duration: 320, easing: 'ease-out' }
          );
          return;
        }
      } catch {
        // fallback below
      }
    }
    safeAnimate(el, [{ opacity: 0 }, { opacity: targetOpacity }], { duration: 300, easing: 'ease-out' });
  });

  // 3. チェリーピックエッジ
  svg.querySelectorAll('.gitgraph-cherry-edge').forEach(el => {
    const k = el.getAttribute('data-cherry-key');
    if (!k || prev.cherries.has(k)) return;
    safeAnimate(el, [{ opacity: 0 }, { opacity: 0.55 }], { duration: 320, easing: 'ease-out' });
  });

  // 4. ブランチポインタ（旧座標→新座標へスライド移動／新規フェードイン）
  svg.querySelectorAll('.gitgraph-ref').forEach(el => {
    const name = el.getAttribute('data-ref-name');
    if (!name) return;
    const x = parseFloat(el.getAttribute('data-anchor-x') || '');
    const y = parseFloat(el.getAttribute('data-center-y') || '');
    const prevRef = prev.refs.get(name);
    if (!prevRef) {
      movedRefs.add(name);
      safeAnimate(
        el,
        [
          { opacity: 0, transform: 'translateX(10px)' },
          { opacity: 1, transform: 'translateX(0px)' }
        ],
        { duration: 280, easing: easeSpring }
      );
    } else if (Number.isFinite(x) && Number.isFinite(y)) {
      const dx = prevRef.x - x;
      const dy = prevRef.y - y;
      if (Math.abs(dx) > 0.5 || Math.abs(dy) > 0.5) {
        movedRefs.add(name);
        safeAnimate(
          el,
          [
            { transform: `translate(${dx}px, ${dy}px)` },
            { transform: 'translate(0px, 0px)' }
          ],
          { duration: 320, easing: easeSpring }
        );
      }
    }
  });

  // 移動・新規ポインタのコネクタ線を自然にフェード
  svg.querySelectorAll('.gitgraph-ref-connector').forEach(el => {
    const name = el.getAttribute('data-ref-name');
    if (!name || !movedRefs.has(name)) return;
    safeAnimate(el, [{ opacity: 0.15 }, { opacity: 1 }], { duration: 280, easing: 'ease-out' });
  });

  // 5. HEAD ポインタ（ブランチ切替・ポインタ移動に追従スライド）
  const headEl = svg.querySelector('.gitgraph-head');
  if (headEl) {
    const x = parseFloat(headEl.getAttribute('data-head-x') || '');
    const y = parseFloat(headEl.getAttribute('data-head-y') || '');
    if (!prev.head) {
      safeAnimate(
        headEl,
        [
          { opacity: 0, transform: 'translateX(10px)' },
          { opacity: 1, transform: 'translateX(0px)' }
        ],
        { duration: 280, easing: easeSpring }
      );
    } else if (Number.isFinite(x) && Number.isFinite(y)) {
      const dx = prev.head.x - x;
      const dy = prev.head.y - y;
      if (Math.abs(dx) > 0.5 || Math.abs(dy) > 0.5) {
        safeAnimate(
          headEl,
          [
            { transform: `translate(${dx}px, ${dy}px)` },
            { transform: 'translate(0px, 0px)' }
          ],
          { duration: 320, easing: easeSpring }
        );
      }
    }
  }

  // 6. 新規タグ
  svg.querySelectorAll('.gitgraph-tag-badge').forEach(el => {
    const k = el.getAttribute('data-tag-key');
    if (!k || prev.tags.has(k)) return;
    safeAnimate(
      el,
      [
        { opacity: 0, transform: 'translateY(-6px)' },
        { opacity: 1, transform: 'translateY(0px)' }
      ],
      { duration: 260, easing: easeSpring }
    );
  });

  // 7. マージ種別（--no-ff / --ff-only / FF-ONLY 中断）に応じた専用モーション
  const mergeKind = svg.getAttribute('data-merge-kind');
  const mergeCommitId = svg.getAttribute('data-merge-commit');
  if (mergeKind === 'ff-only-rejected') {
    // 分岐により --ff-only が拒否されたことを HEAD / ポインタのシェイクで表現
    const targets: Element[] = [];
    const headNode = svg.querySelector('.gitgraph-head');
    if (headNode) targets.push(headNode);
    svg.querySelectorAll('.gitgraph-ref').forEach(el => {
      const rect = el.querySelector('rect');
      if (rect && rect.getAttribute('stroke-width') === '2') {
        targets.push(el);
      }
    });
    for (const target of targets) {
      safeAnimate(
        target,
        [
          { transform: 'translateX(0px)' },
          { transform: 'translateX(-6px)' },
          { transform: 'translateX(6px)' },
          { transform: 'translateX(-4px)' },
          { transform: 'translateX(4px)' },
          { transform: 'translateX(0px)' }
        ],
        { duration: 420, easing: 'ease-in-out' }
      );
    }
  } else if ((mergeKind === 'no-ff' || mergeKind === 'three-way') && mergeCommitId) {
    // マージコミット（二重リング）の合流バウンス強調
    const commitEl = Array.from(svg.querySelectorAll('.gitgraph-commit')).find(
      el => el.getAttribute('data-commit-id') === mergeCommitId
    );
    if (commitEl) {
      const cx = commitEl.getAttribute('data-cx') || '0';
      const cy = commitEl.getAttribute('data-cy') || '0';
      (commitEl as SVGElement).style.transformOrigin = `${cx}px ${cy}px`;
      safeAnimate(
        commitEl,
        [
          { opacity: 0, transform: 'scale(0.3)' },
          { opacity: 1, transform: 'scale(1.24)', offset: 0.65 },
          { opacity: 1, transform: 'scale(1)' }
        ],
        { duration: mergeKind === 'no-ff' ? 420 : 360, easing: easeSpring }
      );
    }
  } else if ((mergeKind === 'ff' || mergeKind === 'ff-only') && mergeCommitId) {
    // Fast-forward 到達先コミットのパルス強調
    const commitEl = Array.from(svg.querySelectorAll('.gitgraph-commit')).find(
      el => el.getAttribute('data-commit-id') === mergeCommitId
    );
    if (commitEl) {
      const cx = commitEl.getAttribute('data-cx') || '0';
      const cy = commitEl.getAttribute('data-cy') || '0';
      (commitEl as SVGElement).style.transformOrigin = `${cx}px ${cy}px`;
      safeAnimate(
        commitEl,
        [
          { transform: 'scale(1)' },
          { transform: 'scale(1.18)', offset: 0.5 },
          { transform: 'scale(1)' }
        ],
        { duration: 320, easing: 'ease-out' }
      );
    }
  }
}

export interface MountGitGraphPlayerParams {
  index: number;
  frameEl: HTMLElement;
  viewportEl: HTMLElement;
  code: string;
  mainBranchName?: string;
  options: GitGraphDisplayOptions;
  isVisual: boolean;
  initialStep?: number;
  onStepChange?: (step: number) => void;
  postProcess: (svg: string) => string;
  onSvgMounted?: (svgEl: SVGElement | null, isInitial: boolean) => void;
}

export function mountGitGraphPlayer(params: MountGitGraphPlayerParams): { ok: boolean; error?: string } {
  const {
    index,
    frameEl,
    viewportEl,
    code,
    mainBranchName,
    options,
    isVisual,
    initialStep,
    onStepChange,
    postProcess,
    onSvgMounted
  } = params;

  disposeGitGraphPlayer(index);

  const parsed = parseGitCommands(code, mainBranchName || 'main');
  if (parsed.steps.length === 0) {
    return { ok: false, error: parsed.errors[0] || 'No executable git commands found' };
  }

  const snapshots = evaluateGitCommandSnapshots(parsed);
  const totalSteps = parsed.steps.length;
  const showOrphans = options.showOrphans !== false;
  const palette = resolveGitGraphPalette(isVisual);
  const layoutHints = computeGitGraphLayoutHints(snapshots, options, palette, showOrphans);

  let currentStep =
    typeof initialStep === 'number' && Number.isFinite(initialStep)
      ? Math.max(0, Math.min(totalSteps, Math.trunc(initialStep)))
      : totalSteps;
  let speedIdx = 0;
  let timerId: ReturnType<typeof setInterval> | null = null;

  const stopAutoPlay = (): void => {
    if (timerId !== null) {
      clearInterval(timerId);
      timerId = null;
    }
    updatePlayButton();
  };

  let playerEl = frameEl.querySelector(`.gitgraph-player[data-player-index="${index}"]`) as HTMLElement | null;
  if (!playerEl) {
    playerEl = document.createElement('div');
    playerEl.className = 'gitgraph-player';
    playerEl.setAttribute('data-player-index', String(index));
    frameEl.appendChild(playerEl);
  }

  const warningsHtml = parsed.warnings.length > 0
    ? `<div class="gitgraph-player-warnings" role="status">${parsed.warnings.map(w => `<div>${escapeHtml(w)}</div>`).join('')}</div>`
    : '';

  const mergeBadgeHtml = (stepIndex: number): { html: string; rejected: boolean } => {
    const ev = snapshots[stepIndex]?.lastEvent;
    if (!ev || ev.type !== 'merge') return { html: '', rejected: false };
    switch (ev.mergeKind) {
      case 'ff':
        return { html: `<span class="gitgraph-merge-badge is-ff">${escapeHtml(t('gitgraph.mergeFf'))}</span>`, rejected: false };
      case 'ff-only':
        return { html: `<span class="gitgraph-merge-badge is-ff">${escapeHtml(t('gitgraph.mergeFfOnly'))}</span>`, rejected: false };
      case 'ff-only-rejected':
        return { html: `<span class="gitgraph-merge-badge is-rejected">${escapeHtml(t('gitgraph.mergeFfRejected'))}</span>`, rejected: true };
      case 'no-ff':
        return { html: `<span class="gitgraph-merge-badge is-no-ff">${escapeHtml(t('gitgraph.mergeNoFf'))}</span>`, rejected: false };
      case 'three-way':
        return { html: `<span class="gitgraph-merge-badge is-three-way">${escapeHtml(t('gitgraph.mergeThreeWay'))}</span>`, rejected: false };
      default:
        return { html: '', rejected: false };
    }
  };

  const cmdItemsHtml = [
    ...parsed.steps.map(s => {
      const badge = mergeBadgeHtml(s.index);
      // クリックすると「この行を次に実行する状態（Step s.index - 1）」へ移動する
      return `<button type="button" class="gitgraph-cmd-item${badge.rejected ? ' is-rejected' : ''}" data-step="${s.index - 1}">`
        + `<span class="gitgraph-cmd-marker" aria-hidden="true"></span>`
        + `<span class="gitgraph-cmd-step">${s.index}</span>`
        + `<code class="gitgraph-cmd-code">${escapeHtml(s.rawCommand)}</code>`
        + badge.html
        + `</button>`;
    }),
    `<button type="button" class="gitgraph-cmd-item is-end" data-step="${totalSteps}">`
      + `<span class="gitgraph-cmd-marker" aria-hidden="true"></span>`
      + `<span class="gitgraph-cmd-step">✓</span>`
      + `<code class="gitgraph-cmd-code is-initial">${escapeHtml(t('gitgraph.completed'))}</code>`
      + `</button>`
  ].join('');

  playerEl.innerHTML =
    `<div class="gitgraph-player-bar" role="toolbar" aria-label="${escapeHtml(t('gitgraph.playerAria'))}">`
    + `<div class="gitgraph-player-controls">`
    + `<button type="button" class="gitgraph-ctrl-btn" data-ctrl="first" title="${escapeHtml(t('gitgraph.first'))}" aria-label="${escapeHtml(t('gitgraph.first'))}">|◀</button>`
    + `<button type="button" class="gitgraph-ctrl-btn" data-ctrl="prev" title="${escapeHtml(t('gitgraph.prev'))}" aria-label="${escapeHtml(t('gitgraph.prev'))}">◀</button>`
    + `<button type="button" class="gitgraph-ctrl-btn is-play" data-ctrl="toggle" title="${escapeHtml(t('gitgraph.play'))}" aria-label="${escapeHtml(t('gitgraph.play'))}" aria-pressed="false">▶</button>`
    + `<button type="button" class="gitgraph-ctrl-btn" data-ctrl="next" title="${escapeHtml(t('gitgraph.next'))}" aria-label="${escapeHtml(t('gitgraph.next'))}">▶</button>`
    + `<button type="button" class="gitgraph-ctrl-btn" data-ctrl="last" title="${escapeHtml(t('gitgraph.last'))}" aria-label="${escapeHtml(t('gitgraph.last'))}">▶|</button>`
    + `</div>`
    + `<div class="gitgraph-player-scrub">`
    + `<input type="range" class="gitgraph-step-slider" min="0" max="${totalSteps}" value="${currentStep}" aria-label="${escapeHtml(t('gitgraph.sliderAria'))}" />`
    + `<span class="gitgraph-step-counter" data-step-counter>${currentStep} / ${totalSteps}</span>`
    + `<button type="button" class="gitgraph-speed-btn" data-ctrl="speed" title="${escapeHtml(t('gitgraph.speedTitle'))}">1x</button>`
    + `</div>`
    + `</div>`
    + warningsHtml
    + `<div class="gitgraph-cmd-list" role="list" aria-label="${escapeHtml(t('gitgraph.commandListAria'))}">${cmdItemsHtml}</div>`;

  const playBtn = playerEl.querySelector('[data-ctrl="toggle"]') as HTMLButtonElement | null;
  const firstBtn = playerEl.querySelector('[data-ctrl="first"]') as HTMLButtonElement | null;
  const prevBtn = playerEl.querySelector('[data-ctrl="prev"]') as HTMLButtonElement | null;
  const nextBtn = playerEl.querySelector('[data-ctrl="next"]') as HTMLButtonElement | null;
  const lastBtn = playerEl.querySelector('[data-ctrl="last"]') as HTMLButtonElement | null;
  const speedBtn = playerEl.querySelector('[data-ctrl="speed"]') as HTMLButtonElement | null;
  const slider = playerEl.querySelector('.gitgraph-step-slider') as HTMLInputElement | null;
  const counterEl = playerEl.querySelector('[data-step-counter]') as HTMLElement | null;
  const listEl = playerEl.querySelector('.gitgraph-cmd-list') as HTMLElement | null;
  const cmdButtons = Array.from(playerEl.querySelectorAll('.gitgraph-cmd-item')) as HTMLButtonElement[];

  function updatePlayButton(): void {
    if (!playBtn) return;
    const isPlaying = timerId !== null;
    playBtn.textContent = isPlaying ? '⏸' : '▶';
    playBtn.setAttribute('aria-pressed', isPlaying ? 'true' : 'false');
    const label = isPlaying ? t('gitgraph.pause') : t('gitgraph.play');
    playBtn.title = label;
    playBtn.setAttribute('aria-label', label);
    playBtn.classList.toggle('is-playing', isPlaying);
  }

  function scrollCurrentCommandIntoList(activeBtn: HTMLButtonElement | undefined): void {
    if (!listEl || !activeBtn) return;
    const itemTop = activeBtn.offsetTop;
    const itemBottom = itemTop + activeBtn.offsetHeight;
    const viewTop = listEl.scrollTop;
    const viewBottom = viewTop + listEl.clientHeight;
    if (itemTop < viewTop) {
      listEl.scrollTop = itemTop;
    } else if (itemBottom > viewBottom) {
      listEl.scrollTop = itemBottom - listEl.clientHeight;
    }
  }

  function renderStep(step: number, animate: boolean, isInitial = false): void {
    const clamped = Math.max(0, Math.min(totalSteps, step));
    const prevSvg = animate ? (viewportEl.querySelector(':scope > svg') as SVGElement | null) : null;
    const prevSnap = animate ? captureSvgSnapshot(prevSvg) : null;

    currentStep = clamped;
    const rawSvg = renderGitGraphSvg(snapshots[currentStep], options, palette, showOrphans, layoutHints);
    const withId = rawSvg.replace('<svg ', `<svg id="gitgraph-render-${index}" `);
    const finalSvg = postProcess(withId);
    viewportEl.innerHTML = finalSvg;

    const newSvg = viewportEl.querySelector(':scope > svg') as SVGElement | null;
    if (onSvgMounted) onSvgMounted(newSvg, isInitial);
    if (animate && prevSnap) {
      animateSvgTransition(prevSnap, newSvg);
    }

    if (slider) slider.value = String(currentStep);
    if (counterEl) counterEl.textContent = `${currentStep} / ${totalSteps}`;
    if (firstBtn) firstBtn.disabled = currentStep <= 0;
    if (prevBtn) prevBtn.disabled = currentStep <= 0;
    if (nextBtn) nextBtn.disabled = currentStep >= totalSteps;
    if (lastBtn) lastBtn.disabled = currentStep >= totalSteps;

    // Step k のとき: 0..k-1 番目の要素（1..k 行目）が実行済み、k 番目の要素（k+1 行目 or 完了行）が次に実行される行
    let activeBtn: HTMLButtonElement | undefined;
    cmdButtons.forEach((btn, idx) => {
      const isCurrent = idx === currentStep;
      const isDone = idx < currentStep;
      btn.classList.toggle('is-current', isCurrent);
      btn.classList.toggle('is-done', isDone);
      btn.setAttribute('aria-current', isCurrent ? 'step' : 'false');
      const marker = btn.querySelector('.gitgraph-cmd-marker');
      if (marker) {
        marker.textContent = isCurrent ? (idx < totalSteps ? '▶' : '●') : (isDone ? '✓' : '');
      }
      if (isCurrent) activeBtn = btn;
    });
    scrollCurrentCommandIntoList(activeBtn);

    if (onStepChange) onStepChange(currentStep);
  }

  function startAutoPlay(): void {
    stopAutoPlay();
    if (currentStep >= totalSteps) {
      renderStep(0, false);
    }
    const intervalMs = Math.max(250, Math.round(safePositiveDiv(BASE_INTERVAL_MS, SPEED_OPTIONS[speedIdx], BASE_INTERVAL_MS)));
    timerId = setInterval(() => {
      if (!frameEl.isConnected) {
        stopAutoPlay();
        return;
      }
      if (currentStep >= totalSteps) {
        stopAutoPlay();
        return;
      }
      renderStep(currentStep + 1, true);
      if (currentStep >= totalSteps) {
        stopAutoPlay();
      }
    }, intervalMs);
    updatePlayButton();
  }

  playerEl.onclick = e => {
    e.stopPropagation();
  };

  if (firstBtn) {
    firstBtn.onclick = () => {
      stopAutoPlay();
      renderStep(0, true);
    };
  }
  if (prevBtn) {
    prevBtn.onclick = () => {
      stopAutoPlay();
      renderStep(currentStep - 1, true);
    };
  }
  if (nextBtn) {
    nextBtn.onclick = () => {
      stopAutoPlay();
      renderStep(currentStep + 1, true);
    };
  }
  if (lastBtn) {
    lastBtn.onclick = () => {
      stopAutoPlay();
      renderStep(totalSteps, true);
    };
  }
  if (playBtn) {
    playBtn.onclick = () => {
      if (timerId !== null) {
        stopAutoPlay();
      } else {
        startAutoPlay();
      }
    };
  }
  if (speedBtn) {
    speedBtn.onclick = () => {
      speedIdx = safeMod(speedIdx + 1, SPEED_OPTIONS.length, 0);
      speedBtn.textContent = `${SPEED_OPTIONS[speedIdx]}x`;
      if (timerId !== null) {
        startAutoPlay();
      }
    };
  }
  if (slider) {
    slider.oninput = () => {
      stopAutoPlay();
      renderStep(parseInt(slider.value, 10), true);
    };
  }
  cmdButtons.forEach(btn => {
    btn.onclick = () => {
      stopAutoPlay();
      const targetStep = parseInt(btn.getAttribute('data-step') || '0', 10);
      renderStep(targetStep, true);
    };
  });

  // A4 縦横・印刷用の複数画像ストーリーボード（空行区切りフェーズごとに 1 枚の静止画＋コマンド抜粋）
  let storyboardEl = frameEl.querySelector(
    `.gitgraph-storyboard[data-storyboard-index="${index}"]`
  ) as HTMLElement | null;
  if (!storyboardEl) {
    storyboardEl = document.createElement('div');
    storyboardEl.className = 'gitgraph-storyboard';
    storyboardEl.setAttribute('data-storyboard-index', String(index));
    frameEl.appendChild(storyboardEl);
  }
  const phasesToRender = parsed.phases.length > 0
    ? parsed.phases
    : [{ index: 1, startStep: 1, endStep: totalSteps, commands: parsed.steps.map(s => s.rawCommand) }];
  storyboardEl.innerHTML = phasesToRender.map(phase => {
    const phaseSvgRaw = renderGitGraphSvg(
      snapshots[phase.endStep],
      options,
      palette,
      showOrphans,
      layoutHints
    );
    const phaseSvg = postProcess(phaseSvgRaw);
    const rangeLabel = phase.startStep === phase.endStep
      ? `Step ${phase.startStep}`
      : `Step ${phase.startStep}–${phase.endStep}`;
    const headingText = phase.title
      ? `${phase.index}. ${phase.title}`
      : `Phase ${phase.index}`;
    return `<figure class="gitgraph-storyboard-item" data-phase-index="${phase.index}">`
      + `<figcaption class="gitgraph-storyboard-caption">`
      + `<span class="gitgraph-storyboard-title">${escapeHtml(headingText)}</span>`
      + `<span class="gitgraph-storyboard-range">${escapeHtml(rangeLabel)}</span>`
      + `</figcaption>`
      + `<pre class="gitgraph-storyboard-cmds"><code>${escapeHtml(phase.commands.join('\n'))}</code></pre>`
      + `<div class="gitgraph-storyboard-svg">${phaseSvg}</div>`
      + `</figure>`;
  }).join('');

  activeDisposers.set(index, stopAutoPlay);
  renderStep(currentStep, false, true);
  return { ok: true };
}
