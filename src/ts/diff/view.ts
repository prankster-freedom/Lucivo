// 差分比較オーバーレイ画面コントローラ（ARC-DIFF-001, FR-DIFF-001〜007）。
import { safeMod } from '../utils/safe-math';
import type { DiffDiagramSlot, DiffHost, DiffInput } from './contract';
import { computeDocumentDiff, type DiffDocumentResult } from './engine';
import {
  renderBlockPairRow,
  renderFileSelectorHtml,
  statusBadgeLabel
} from './view-render';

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

  private async render(preserveScroll: boolean): Promise<void> {
    const overlay = this.getOverlay();
    const host = this.host;
    const input = this.currentInput;
    if (!overlay || !host || !input) return;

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
    workspace.className = `diff-workspace${this.tocOpen ? '' : ' is-toc-hidden'}`;
    workspace.appendChild(this.buildToc(host, result));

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

    // 描画後処理（数式・絵文字・図表遅延レンダリング）
    host.renderMath(mainScroll);
    host.renderEmoji(mainScroll);
    if (diagramSlots.length > 0) {
      await host.renderDiagrams(mainScroll, diagramSlots);
      if (mySeq !== this.renderSeq) return;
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
      if (sec.status !== 'equal') {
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
      for (const pair of sec.pairs) {
        if (this.changedOnly && pair.status === 'equal') continue;
        secEl.appendChild(renderBlockPairRow(pair, ctx));
      }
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
      for (const pair of sec.pairs) {
        if (this.changedOnly && pair.status === 'equal') continue;
        const rowWrap = renderBlockPairRow(pair, ctx);
        const leftCell = rowWrap.querySelector<HTMLElement>('.diff-pane-cell.is-left');
        const rightCell = rowWrap.querySelector<HTMLElement>('.diff-pane-cell.is-right');
        if (leftCell) {
          const item = document.createElement('div');
          item.className = `diff-indep-item is-${pair.status}`;
          if (pair.status !== 'equal') item.dataset.diffChange = '1';
          item.appendChild(leftCell);
          lSec.appendChild(item);
        }
        if (rightCell) {
          const item = document.createElement('div');
          item.className = `diff-indep-item is-${pair.status}`;
          item.appendChild(rightCell);
          rSec.appendChild(item);
        }
      }
      leftCol.appendChild(lSec);
      rightCol.appendChild(rSec);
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

    controls.appendChild(mkBtn('diff-btn-toc', host.t('diff.tocBtn'), () => {
      this.tocOpen = !this.tocOpen;
      void this.render(true);
    }, this.tocOpen));

    controls.appendChild(mkBtn('diff-toggle-changed-only', host.t('diff.changedOnly'), () => {
      this.changedOnly = !this.changedOnly;
      this.activeChangeIdx = -1;
      void this.render(false);
    }, this.changedOnly));

    controls.appendChild(mkBtn('diff-toggle-ignore-fmt', host.t('diff.ignoreFormatting'), () => {
      this.ignoreFormatting = !this.ignoreFormatting;
      this.activeChangeIdx = -1;
      void this.render(true);
    }, this.ignoreFormatting));

    controls.appendChild(mkBtn('diff-toggle-sync-scroll', host.t('diff.syncScroll'), () => {
      this.syncScroll = !this.syncScroll;
      void this.render(false);
    }, this.syncScroll));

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
      const main = document.createElement('span');
      main.className = 'diff-pane-label';
      main.textContent = label;
      box.appendChild(main);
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
      label.textContent = sec.rightHeading || sec.leftHeading || host.t('diff.preamble');
      btn.append(badge, label);
      if (sec.changeCount > 0) {
        const cnt = document.createElement('span');
        cnt.className = 'diff-toc-count';
        cnt.textContent = String(sec.changeCount);
        btn.appendChild(cnt);
      }
      btn.onclick = () => {
        const target = this.getOverlay()?.querySelector<HTMLElement>(`[data-diff-section-id="${sec.id}"]`);
        target?.scrollIntoView({ behavior: 'smooth', block: 'start' });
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
