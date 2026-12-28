// 差分比較オーバーレイ画面コントローラ（ARC-DIFF-001, FR-DIFF-001〜007）。
import { safeMod } from '../utils/safe-math';
import type { DiffDiagramSlot, DiffHost, DiffInput } from './contract';
import { computeDocumentDiff, type DiffDocumentResult } from './engine';
import {
  renderBlockPairRow,
  renderFileSelectorHtml,
  statusBadgeLabel
} from './view-render';

const NARROW_TOC_BREAKPOINT = 1100;

export class DiffViewController {
  private host: DiffHost | null = null;
  private overlay: HTMLElement | null = null;
  private currentInput: DiffInput | null = null;
  private lastResult: DiffDocumentResult | null = null;
  private openState = false;
  private ignoreFormatting = true;
  private changedOnly = false;
  private syncScroll = true;
  private tocOpen = true;
  private activeChangeIdx = -1;
  private renderSeq = 0;
  private resizeObserver: ResizeObserver | null = null;

  configure(host: DiffHost): void {
    this.host = host;
  }

  isOpen(): boolean {
    return this.openState;
  }

  private getOverlay(): HTMLElement | null {
    if (!this.overlay) {
      this.overlay = document.getElementById('diff-overlay');
    }
    return this.overlay;
  }

  async open(input: DiffInput): Promise<void> {
    this.currentInput = input;
    this.activeChangeIdx = -1;
    this.openState = true;
    // 狭幅・VS Code 分割ペインでは初期状態で目次を閉じ、2 列表示の可読幅を確保する
    this.tocOpen = typeof window !== 'undefined' ? window.innerWidth > NARROW_TOC_BREAKPOINT : true;
    const overlay = this.getOverlay();
    if (overlay) {
      overlay.classList.remove('hidden');
      document.documentElement.classList.add('is-diff-open');
    }
    await this.render(false);
  }

  async update(input: DiffInput, opts?: { preserveScroll?: boolean }): Promise<void> {
    this.currentInput = input;
    if (!this.openState) {
      await this.open(input);
      return;
    }
    await this.render(Boolean(opts?.preserveScroll));
  }

  close(): void {
    if (!this.openState) return;
    this.openState = false;
    this.currentInput = null;
    this.lastResult = null;
    this.activeChangeIdx = -1;
    this.disconnectResizeObserver();
    const overlay = this.getOverlay();
    if (overlay) {
      overlay.classList.add('hidden');
      overlay.replaceChildren();
    }
    document.documentElement.classList.remove('is-diff-open');
    this.host?.onClose();
  }

  refreshTheme(): void {
    if (!this.openState || !this.currentInput) return;
    void this.render(true);
  }

  refreshLang(): void {
    if (!this.openState || !this.currentInput) return;
    void this.render(true);
  }

  private disconnectResizeObserver(): void {
    if (this.resizeObserver) {
      this.resizeObserver.disconnect();
      this.resizeObserver = null;
    }
  }

  /**
   * 左右独立した <table> の対応する <tr> の高さを揃え、横方向のズレを防ぐ。
   * 1 列縦積み（768px 以下）では固定高さを解除する。
   */
  private syncTableRowHeights(scope: HTMLElement): void {
    const stacked = typeof window !== 'undefined' && window.innerWidth <= 768;
    const tableRows = scope.querySelectorAll<HTMLElement>('.diff-pair-row.is-table-diff');
    tableRows.forEach(pairRow => {
      const leftTrs = Array.from(pairRow.querySelectorAll<HTMLTableRowElement>('.diff-pane-cell.is-left .diff-table tr'));
      const rightTrs = Array.from(pairRow.querySelectorAll<HTMLTableRowElement>('.diff-pane-cell.is-right .diff-table tr'));
      const count = Math.min(leftTrs.length, rightTrs.length);
      for (let i = 0; i < count; i++) {
        leftTrs[i].style.height = '';
        rightTrs[i].style.height = '';
      }
      if (stacked || count === 0) return;
      for (let i = 0; i < count; i++) {
        const lh = leftTrs[i].getBoundingClientRect().height;
        const rh = rightTrs[i].getBoundingClientRect().height;
        const maxH = Math.ceil(Math.max(lh, rh));
        if (maxH > 0) {
          leftTrs[i].style.height = `${maxH}px`;
          rightTrs[i].style.height = `${maxH}px`;
        }
      }
    });
  }

  private async render(preserveScroll: boolean): Promise<void> {
    const overlay = this.getOverlay();
    const host = this.host;
    const input = this.currentInput;
    if (!overlay || !host || !input) return;

    this.disconnectResizeObserver();
    const mySeq = ++this.renderSeq;
    const prevScroller = overlay.querySelector<HTMLElement>('.diff-main-scroll');
    const prevScrollTop = preserveScroll && prevScroller ? prevScroller.scrollTop : 0;

    const result = computeDocumentDiff(
      input.left.text,
      input.right.text,
      body => host.lexMarkdown(body),
      { ignoreFormatting: this.ignoreFormatting }
    );
    this.lastResult = result;

    overlay.dataset.appearance = host.getAppearance();
    overlay.replaceChildren();

    const shell = document.createElement('div');
    shell.className = 'diff-shell';
    shell.appendChild(this.buildTopbar(host, input, result));

    if (result.formattingOnlyDiff) {
      const banner = document.createElement('div');
      banner.className = 'diff-format-only-banner';
      banner.setAttribute('role', 'status');
      const msg = document.createElement('span');
      msg.textContent = host.t('diff.formattingOnlyBanner');
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'diff-btn diff-btn-subtle';
      btn.textContent = host.t('diff.switchToStrict');
      btn.onclick = () => {
        this.ignoreFormatting = false;
        void this.render(true);
      };
      banner.append(msg, btn);
      shell.appendChild(banner);
    }

    const workspace = document.createElement('div');
    workspace.className = `diff-workspace${this.tocOpen ? ' is-toc-open' : ' is-toc-hidden'}`;
    workspace.appendChild(this.buildToc(host, result));

    // 狭幅ドロワー時の背面タップで目次を閉じるためのバックドロップ
    const tocBackdrop = document.createElement('div');
    tocBackdrop.className = 'diff-toc-backdrop';
    tocBackdrop.onclick = () => {
      this.tocOpen = false;
      workspace.classList.remove('is-toc-open');
      workspace.classList.add('is-toc-hidden');
      const tocBtn = overlay.querySelector<HTMLButtonElement>('#diff-btn-toc');
      if (tocBtn) {
        tocBtn.classList.remove('is-active');
        tocBtn.setAttribute('aria-pressed', 'false');
      }
    };
    workspace.appendChild(tocBackdrop);

    const contentWrap = document.createElement('div');
    contentWrap.className = 'diff-content-wrap';
    contentWrap.appendChild(this.buildPaneHeaders(input));

    const mainScroll = document.createElement('div');
    mainScroll.className = `diff-main-scroll${this.syncScroll ? '' : ' is-unsynced'}`;

    const diagramSlots: DiffDiagramSlot[] = [];
    const slotSeq = { value: 0 };
    const visibleSections = result.sections.filter(s => !this.changedOnly || s.status !== 'equal');

    if (visibleSections.length === 0) {
      const emptyEl = document.createElement('div');
      emptyEl.className = 'diff-empty-state';
      emptyEl.textContent = result.formattingOnlyDiff
        ? host.t('diff.formattingOnlyBanner')
        : host.t('diff.noDifferences');
      mainScroll.appendChild(emptyEl);
    } else if (this.syncScroll) {
      this.renderAlignedSections(mainScroll, visibleSections, { host, input, diagramSlots, slotSeq });
    } else {
      this.renderIndependentSections(mainScroll, visibleSections, { host, input, diagramSlots, slotSeq });
    }

    contentWrap.appendChild(mainScroll);
    workspace.appendChild(contentWrap);
    shell.appendChild(workspace);
    overlay.appendChild(shell);

    if (preserveScroll && prevScrollTop > 0) {
      mainScroll.scrollTop = prevScrollTop;
    }

    this.syncJumpCounter();

    // 描画後処理（数式・絵文字・表行高さ同期・図表遅延レンダリング）
    host.renderMath(mainScroll);
    host.renderEmoji(mainScroll);
    this.syncTableRowHeights(mainScroll);

    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => {
        if (this.openState && mainScroll.isConnected) {
          this.syncTableRowHeights(mainScroll);
        }
      });
      this.resizeObserver.observe(mainScroll);
    }

    if (diagramSlots.length > 0) {
      await host.renderDiagrams(mainScroll, diagramSlots);
      if (mySeq !== this.renderSeq) return;
      this.syncTableRowHeights(mainScroll);
    }
    if (preserveScroll && prevScrollTop > 0) {
      mainScroll.scrollTop = prevScrollTop;
    }
  }

  private renderAlignedSections(
    container: HTMLElement,
    sections: DiffDocumentResult['sections'],
    ctx: { host: DiffHost; input: DiffInput; diagramSlots: DiffDiagramSlot[]; slotSeq: { value: number } }
  ): void {
    for (const sec of sections) {
      const secEl = document.createElement('section');
      secEl.className = `diff-section is-${sec.status}`;
      secEl.dataset.diffSectionId = sec.id;

      const visiblePairs = sec.pairs.filter(pair => !this.changedOnly || pair.status !== 'equal');
      const firstIsHeading = visiblePairs.length > 0
        && (visiblePairs[0].left?.kind === 'heading' || visiblePairs[0].right?.kind === 'heading');

      // 移動章のとき、または見出しを持たない冒頭セクション・変更のみ表示で見出しが省かれたときだけコンパクトバナーを表示する
      if (sec.status === 'moved') {
        const secHead = document.createElement('div');
        secHead.className = 'diff-section-banner is-moved';
        const badge = document.createElement('span');
        badge.className = 'diff-change-chip is-moved';
        badge.textContent = statusBadgeLabel(ctx.host, 'moved');
        const note = document.createElement('span');
        note.className = 'diff-section-banner-title';
        const pos = (sec.movedFromIndex ?? 0) + 1;
        const movedHeading = !firstIsHeading ? (sec.rightHeading || sec.leftHeading) : '';
        note.textContent = movedHeading
          ? `${movedHeading} — ${ctx.host.t('diff.movedSectionNote', { pos })}`
          : ctx.host.t('diff.movedSectionNote', { pos });
        secHead.append(badge, note);
        secEl.appendChild(secHead);
      } else if (sec.status !== 'equal' && !firstIsHeading) {
        const secHead = document.createElement('div');
        secHead.className = 'diff-section-banner';
        const badge = document.createElement('span');
        badge.className = `diff-change-chip is-${sec.status}`;
        badge.textContent = statusBadgeLabel(ctx.host, sec.status);
        const title = document.createElement('span');
        title.className = 'diff-section-banner-title';
        title.textContent = sec.rightHeading || sec.leftHeading || ctx.host.t('diff.preamble');
        secHead.append(badge, title);
        secEl.appendChild(secHead);
      }

      visiblePairs.forEach((pair, idx) => {
        const chip = idx === 0 && firstIsHeading && sec.status !== 'equal' && sec.status !== 'moved'
          ? { status: sec.status, changeCount: sec.changeCount }
          : undefined;
        secEl.appendChild(renderBlockPairRow(pair, ctx, chip));
      });
      container.appendChild(secEl);
    }
  }

  private renderIndependentSections(
    container: HTMLElement,
    sections: DiffDocumentResult['sections'],
    ctx: { host: DiffHost; input: DiffInput; diagramSlots: DiffDiagramSlot[]; slotSeq: { value: number } }
  ): void {
    const split = document.createElement('div');
    split.className = 'diff-split-independent';
    const leftCol = document.createElement('div');
    leftCol.className = 'diff-indep-pane is-left';
    const rightCol = document.createElement('div');
    rightCol.className = 'diff-indep-pane is-right';

    for (const sec of sections) {
      const lSec = document.createElement('section');
      lSec.className = `diff-section is-${sec.status}`;
      lSec.dataset.diffSectionId = sec.id;
      const rSec = document.createElement('section');
      rSec.className = `diff-section is-${sec.status}`;
      rSec.dataset.diffSectionId = `${sec.id}-r`;

      const visiblePairs = sec.pairs.filter(pair => !this.changedOnly || pair.status !== 'equal');
      const firstIsHeading = visiblePairs.length > 0
        && (visiblePairs[0].left?.kind === 'heading' || visiblePairs[0].right?.kind === 'heading');

      let lCount = 0;
      let rCount = 0;
      visiblePairs.forEach((pair, idx) => {
        const chip = idx === 0 && firstIsHeading && sec.status !== 'equal'
          ? { status: sec.status, changeCount: sec.changeCount }
          : undefined;
        const rowWrap = renderBlockPairRow(pair, ctx, chip);
        const pairRow = rowWrap.querySelector<HTMLElement>('.diff-pair-row');
        const extraClasses = [
          pairRow?.classList.contains('is-table-diff') ? 'is-table-diff' : '',
          pairRow?.classList.contains('is-structured-diff') ? 'is-structured-diff' : '',
          pairRow?.classList.contains('is-format-only-pair') ? 'is-format-only-pair' : ''
        ].filter(Boolean).join(' ');
        const extraSuffix = extraClasses ? ` ${extraClasses}` : '';
        const leftCell = rowWrap.querySelector<HTMLElement>('.diff-pane-cell.is-left');
        const rightCell = rowWrap.querySelector<HTMLElement>('.diff-pane-cell.is-right');
        const detailsEl = rowWrap.querySelector<HTMLElement>('details.diff-source-details');

        if (leftCell && !leftCell.classList.contains('is-empty')) {
          const item = document.createElement('div');
          item.className = `diff-indep-item is-${pair.status} is-left-side${extraSuffix}`;
          if (pair.status !== 'equal') item.dataset.diffChange = '1';
          item.appendChild(leftCell);
          lSec.appendChild(item);
          lCount++;
        }
        if (rightCell && !rightCell.classList.contains('is-empty')) {
          const item = document.createElement('div');
          item.className = `diff-indep-item is-${pair.status} is-right-side${extraSuffix}`;
          if (pair.status === 'added') item.dataset.diffChange = '1';
          item.appendChild(rightCell);
          if (detailsEl) item.appendChild(detailsEl);
          rSec.appendChild(item);
          rCount++;
        }
      });
      if (lCount > 0) leftCol.appendChild(lSec);
      if (rCount > 0) rightCol.appendChild(rSec);
    }
    split.append(leftCol, rightCol);
    container.appendChild(split);
  }

  private buildTopbar(host: DiffHost, input: DiffInput, result: DiffDocumentResult): HTMLElement {
    const bar = document.createElement('div');
    bar.className = 'diff-topbar';

    const leftGroup = document.createElement('div');
    leftGroup.className = 'diff-topbar-left';
    const titleEl = document.createElement('strong');
    titleEl.className = 'diff-title';
    titleEl.textContent = input.title || `${input.left.label} ↔ ${input.right.label}`;
    titleEl.title = titleEl.textContent;
    leftGroup.appendChild(titleEl);

    const summary = document.createElement('div');
    summary.className = 'diff-summary-badges';
    summary.innerHTML = `<span class="diff-sum-add">+${result.summary.addedBlocks}</span>`
      + `<span class="diff-sum-mod">~${result.summary.modifiedBlocks}</span>`
      + `<span class="diff-sum-del">-${result.summary.removedBlocks}</span>`;
    leftGroup.appendChild(summary);

    const fileOptionsHtml = renderFileSelectorHtml(input);
    if (fileOptionsHtml && host.onSelectFile) {
      const sel = document.createElement('select');
      sel.id = 'diff-file-selector';
      sel.className = 'diff-file-select';
      sel.setAttribute('aria-label', host.t('diff.selectFileAria'));
      sel.innerHTML = fileOptionsHtml;
      sel.onchange = () => {
        if (host.onSelectFile && sel.value) void host.onSelectFile(sel.value);
      };
      leftGroup.appendChild(sel);
    }

    const controls = document.createElement('div');
    controls.className = 'diff-topbar-controls';

    const mkBtn = (id: string, label: string, onClick: () => void, pressed?: boolean): HTMLButtonElement => {
      const b = document.createElement('button');
      b.type = 'button';
      b.id = id;
      b.className = `diff-btn${pressed ? ' is-active' : ''}`;
      b.textContent = label;
      if (pressed !== undefined) b.setAttribute('aria-pressed', String(pressed));
      b.onclick = onClick;
      return b;
    };

    const toggleGroup = document.createElement('div');
    toggleGroup.className = 'diff-btn-group';
    toggleGroup.appendChild(mkBtn('diff-btn-toc', host.t('diff.tocBtn'), () => {
      this.tocOpen = !this.tocOpen;
      const ws = this.getOverlay()?.querySelector<HTMLElement>('.diff-workspace');
      const btn = this.getOverlay()?.querySelector<HTMLButtonElement>('#diff-btn-toc');
      if (ws && btn) {
        ws.classList.toggle('is-toc-open', this.tocOpen);
        ws.classList.toggle('is-toc-hidden', !this.tocOpen);
        btn.classList.toggle('is-active', this.tocOpen);
        btn.setAttribute('aria-pressed', String(this.tocOpen));
      } else {
        void this.render(true);
      }
    }, this.tocOpen));

    toggleGroup.appendChild(mkBtn('diff-toggle-changed-only', host.t('diff.changedOnly'), () => {
      this.changedOnly = !this.changedOnly;
      this.activeChangeIdx = -1;
      void this.render(false);
    }, this.changedOnly));

    toggleGroup.appendChild(mkBtn('diff-toggle-ignore-fmt', host.t('diff.ignoreFormatting'), () => {
      this.ignoreFormatting = !this.ignoreFormatting;
      this.activeChangeIdx = -1;
      void this.render(true);
    }, this.ignoreFormatting));

    toggleGroup.appendChild(mkBtn('diff-toggle-sync-scroll', host.t('diff.syncScroll'), () => {
      this.syncScroll = !this.syncScroll;
      void this.render(false);
    }, this.syncScroll));
    controls.appendChild(toggleGroup);

    const navWrap = document.createElement('div');
    navWrap.className = 'diff-nav-group';
    navWrap.appendChild(mkBtn('diff-btn-prev', '↑', () => this.jumpChange(-1)));
    const counter = document.createElement('span');
    counter.id = 'diff-jump-counter';
    counter.className = 'diff-jump-counter';
    counter.textContent = '0/0';
    navWrap.appendChild(counter);
    navWrap.appendChild(mkBtn('diff-btn-next', '↓', () => this.jumpChange(1)));
    controls.appendChild(navWrap);

    if (input.sourceKind === 'local' && host.onSwapSides) {
      controls.appendChild(mkBtn('diff-btn-swap', host.t('diff.swapSides'), () => host.onSwapSides?.()));
    }
    if (input.sourceKind === 'local' && host.onOpenCompareDialog) {
      controls.appendChild(mkBtn('diff-btn-pick', host.t('diff.changeFiles'), () => host.onOpenCompareDialog?.()));
    }
    if (host.isVscodeChannel() && host.onOpenTextDiff) {
      controls.appendChild(mkBtn('diff-btn-open-text-diff', host.t('diff.openTextDiff'), () => host.onOpenTextDiff?.()));
    }
    if (!document.documentElement.classList.contains('is-vscode-diff-panel')) {
      const closeBtn = mkBtn('diff-btn-close', host.t('diff.close'), () => this.close());
      closeBtn.classList.add('diff-btn-close');
      controls.appendChild(closeBtn);
    }

    bar.append(leftGroup, controls);
    return bar;
  }

  private buildPaneHeaders(input: DiffInput): HTMLElement {
    const head = document.createElement('div');
    head.className = 'diff-pane-headers';
    const mkSide = (side: 'left' | 'right', label: string, sub?: string) => {
      const box = document.createElement('div');
      box.className = `diff-pane-header is-${side}`;
      const dot = document.createElement('span');
      dot.className = `diff-pane-dot is-${side}`;
      const main = document.createElement('span');
      main.className = 'diff-pane-label';
      main.textContent = label;
      main.title = label;
      box.append(dot, main);
      if (sub) {
        const subEl = document.createElement('span');
        subEl.className = 'diff-pane-sublabel';
        subEl.textContent = sub;
        box.appendChild(subEl);
      }
      return box;
    };
    head.append(
      mkSide('left', input.left.label, input.left.subLabel),
      mkSide('right', input.right.label, input.right.subLabel)
    );
    return head;
  }

  private buildToc(host: DiffHost, result: DiffDocumentResult): HTMLElement {
    const aside = document.createElement('aside');
    aside.className = 'diff-toc';
    aside.setAttribute('aria-label', host.t('diff.tocAria'));
    const heading = document.createElement('div');
    heading.className = 'diff-toc-title';
    heading.textContent = `${host.t('diff.tocTitle')} (${result.summary.changedSections}/${result.summary.totalSections})`;
    aside.appendChild(heading);

    const list = document.createElement('div');
    list.className = 'diff-toc-list';
    for (const sec of result.sections) {
      if (this.changedOnly && sec.status === 'equal') continue;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `diff-toc-item is-${sec.status}`;
      btn.dataset.depth = String(sec.headingDepth);
      const badge = document.createElement('span');
      badge.className = `diff-toc-badge is-${sec.status}`;
      badge.textContent = sec.status === 'added' ? '+' : sec.status === 'removed' ? '-' : sec.status === 'modified' ? '~' : sec.status === 'moved' ? '⇄' : '·';
      const label = document.createElement('span');
      label.className = 'diff-toc-label';
      const labelText = sec.rightHeading || sec.leftHeading || host.t('diff.preamble');
      label.textContent = labelText;
      label.title = labelText;
      btn.append(badge, label);
      if (sec.changeCount > 0) {
        const cnt = document.createElement('span');
        cnt.className = 'diff-toc-count';
        cnt.textContent = String(sec.changeCount);
        btn.appendChild(cnt);
      }
      btn.onclick = () => {
        const overlay = this.getOverlay();
        const target = overlay?.querySelector<HTMLElement>(`[data-diff-section-id="${sec.id}"]`)
          ?? overlay?.querySelector<HTMLElement>(`[data-diff-section-id="${sec.id}-r"]`);
        target?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        // 狭幅ドロワー時は項目選択後に自動で閉じる
        if (typeof window !== 'undefined' && window.innerWidth <= NARROW_TOC_BREAKPOINT) {
          this.tocOpen = false;
          const ws = overlay?.querySelector<HTMLElement>('.diff-workspace');
          const tocBtn = overlay?.querySelector<HTMLButtonElement>('#diff-btn-toc');
          if (ws && tocBtn) {
            ws.classList.remove('is-toc-open');
            ws.classList.add('is-toc-hidden');
            tocBtn.classList.remove('is-active');
            tocBtn.setAttribute('aria-pressed', 'false');
          }
        }
      };
      list.appendChild(btn);
    }
    aside.appendChild(list);
    return aside;
  }

  private getChangeNodes(): HTMLElement[] {
    const overlay = this.getOverlay();
    if (!overlay) return [];
    return Array.from(overlay.querySelectorAll<HTMLElement>('[data-diff-change="1"]'));
  }

  private syncJumpCounter(): void {
    const counter = this.getOverlay()?.querySelector<HTMLElement>('#diff-jump-counter');
    if (!counter) return;
    const total = this.getChangeNodes().length;
    if (total === 0) {
      counter.textContent = '0/0';
      return;
    }
    const idx = this.activeChangeIdx >= 0 && this.activeChangeIdx < total ? this.activeChangeIdx + 1 : 0;
    counter.textContent = `${idx}/${total}`;
  }

  private jumpChange(delta: number): void {
    const nodes = this.getChangeNodes();
    if (nodes.length === 0) return;
    if (this.activeChangeIdx < 0) {
      this.activeChangeIdx = delta >= 0 ? 0 : nodes.length - 1;
    } else {
      this.activeChangeIdx = safeMod(this.activeChangeIdx + delta + nodes.length, nodes.length, 0);
    }
    nodes.forEach(n => n.classList.remove('is-jump-active'));
    const target = nodes[this.activeChangeIdx];
    target.classList.add('is-jump-active');
    target.scrollIntoView({ behavior: 'smooth', block: 'center' });
    this.syncJumpCounter();
  }
}
