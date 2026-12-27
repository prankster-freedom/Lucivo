// 本体側の DiffHost 契約実装・js/diff.js 遅延ロード窓口・2 ファイル比較モーダル・GitHub Diff URL 接続
// （ARC-DIFF-001, ARC-DIFF-005, FR-DIFF-001〜008）
import { decodeMarkdown } from '../utils/text-decode';
import { escapeHtml } from '../utils/escape';
import { getLang, getPageLang, onLangChange, t } from '../i18n';
import { decorateAlerts } from '../markdown/callouts';
import { renderEmoji } from '../markdown/emoji';
import { isRelativeSrc, wrapTables } from '../markdown/local-images';
import { renderMath } from '../markdown/math-and-headings';
import { highlightCodeSyntax } from '../markdown/syntax-highlight';
import { DEFAULT_GIT_GRAPH_OPTIONS, renderMermaidGitGraphToSvg } from '../diagram/gitgraph';
import { prepareMermaidSource, setupMermaid } from '../diagram/mermaid-config';
import { postProcessSvg } from '../diagram/svg-postprocess';
import type { DiffDiagramSlot, DiffHost, DiffInput, LucivoDiffApi } from '../diff/contract';
import { sanitizeMarkdownHtml } from './fragment-renderer';
import { registerEscapeHandler } from './keymap';
import { DROPPABLE_FILE_PATTERN, loadLibrary, runtime, setModalOpen, state } from './state';
import { showToast } from './toast';
import { syncBrowserUrl } from './url-loader';
import {
  fetchGitHubDiffFilePair,
  fetchGitHubDiffMetadata,
  type GitHubDiffFile,
  type GitHubDiffMetadata,
  type GitHubDiffUrlSpec
} from './github-diff-url';

declare const mermaid: { render: (id: string, code: string) => Promise<{ svg: string }> } | undefined;

interface SelectedLocalSide {
  file: File | null;
  text: string | null;
  name: string;
}

const compareDraft: { left: SelectedLocalSide; right: SelectedLocalSide } = {
  left: { file: null, text: null, name: '' },
  right: { file: null, text: null, name: '' }
};

let lastInput: DiffInput | null = null;
let configuredInstance: LucivoDiffApi | null = null;
let activeGitHubMeta: GitHubDiffMetadata | null = null;
let diffRenderSeq = 0;
let vscodeOpenTextDiffHandler: (() => void) | null = null;

export function setVscodeOpenTextDiffHandler(handler: (() => void) | null): void {
  vscodeOpenTextDiffHandler = handler;
}

function isVscodeChannel(): boolean {
  return typeof __LUCIVO_CHANNEL__ !== 'undefined' && __LUCIVO_CHANNEL__ === 'vscode';
}

function resolveRelativeImagesInFragment(root: HTMLElement, baseUrl: string | null): void {
  if (!baseUrl) return;
  root.querySelectorAll<HTMLImageElement>('img[src]').forEach(img => {
    const raw = img.getAttribute('src') || '';
    if (!isRelativeSrc(raw)) return;
    try {
      const resolved = new URL(raw, baseUrl);
      if (resolved.protocol === 'http:' || resolved.protocol === 'https:') {
        img.setAttribute('data-original-src', raw);
        img.setAttribute('src', resolved.toString());
      }
    } catch (_) {
      // 不正な相対 URL はそのまま残す
    }
  });
}

function renderMarkdownFragmentForDiff(markdown: string, baseUrl: string | null): string {
  const rawHtml = typeof marked !== 'undefined' && typeof marked.parse === 'function'
    ? String(marked.parse(markdown))
    : `<pre>${escapeHtml(markdown)}</pre>`;
  const sanitized = sanitizeMarkdownHtml(rawHtml);
  const tmp = document.createElement('div');
  tmp.innerHTML = sanitized;
  resolveRelativeImagesInFragment(tmp, baseUrl);
  decorateAlerts(tmp);
  wrapTables(tmp);
  return tmp.innerHTML;
}

async function renderDiffDiagrams(scope: HTMLElement, slots: DiffDiagramSlot[]): Promise<void> {
  const hasMermaid = slots.some(s => s.kind === 'mermaid');
  const hasPlantUml = slots.some(s => s.kind === 'plantuml');
  const hasStructurizr = slots.some(s => s.kind === 'structurizr');

  const [mermaidReady, plantUmlReady, structurizrReady] = await Promise.all([
    hasMermaid ? loadLibrary('mermaid') : Promise.resolve(true),
    hasPlantUml ? loadLibrary('plantuml') : Promise.resolve(true),
    hasStructurizr ? loadLibrary('structurizr') : Promise.resolve(true)
  ]);

  if (hasMermaid && mermaidReady && typeof mermaid !== 'undefined') {
    setupMermaid(false);
  }

  for (const slot of slots) {
    const el = scope.querySelector<HTMLElement>(`[data-diff-diagram-id="${slot.id}"]`);
    if (!el) continue;

    try {
      if (slot.kind === 'gitgraph') {
        const res = renderMermaidGitGraphToSvg(slot.code, DEFAULT_GIT_GRAPH_OPTIONS, false);
        const svgId = `diff-gg-${++diffRenderSeq}`;
        el.innerHTML = postProcessSvg(res.svg.replace('<svg ', `<svg id="${svgId}" `), false);
        continue;
      }
      if (slot.kind === 'plantuml') {
        if (!plantUmlReady || !window.LucivoPlantUml || typeof window.LucivoPlantUml.mountBlock !== 'function') {
          el.textContent = t('diff.diagramLoadFailed');
          continue;
        }
        const frame = document.createElement('div');
        frame.className = 'diagram-frame';
        const vp = document.createElement('div');
        vp.className = 'diagram-viewport';
        frame.appendChild(vp);
        el.replaceChildren(frame);
        window.LucivoPlantUml.mountBlock({
          frameEl: frame,
          viewportEl: vp,
          code: slot.code,
          isVisual: false,
          diagramKind: slot.plantUmlKind
        });
        continue;
      }
      if (slot.kind === 'structurizr') {
        if (!structurizrReady || !window.LucivoStructurizr) {
          el.textContent = t('diff.diagramLoadFailed');
          continue;
        }
        const frame = document.createElement('div');
        frame.className = 'diagram-frame';
        const vp = document.createElement('div');
        vp.className = 'diagram-viewport';
        frame.appendChild(vp);
        el.replaceChildren(frame);
        await window.LucivoStructurizr.mountBlock({
          frameEl: frame,
          viewportEl: vp,
          code: slot.code,
          initialViewKey: slot.initialViewKey,
          isVisual: false
        });
        continue;
      }
      // mermaid
      if (!mermaidReady || typeof mermaid === 'undefined') {
        el.textContent = t('diff.diagramLoadFailed');
        continue;
      }
      const prepared = prepareMermaidSource(slot.code);
      const { svg } = await mermaid.render(`diff-mmd-${++diffRenderSeq}`, prepared);
      el.innerHTML = postProcessSvg(svg, false);
    } catch (_) {
      el.textContent = t('diff.diagramRenderError');
    }
  }
}

async function selectGitHubDiffFile(path: string): Promise<void> {
  if (!activeGitHubMeta) return;
  const target = activeGitHubMeta.markdownFiles.find(f => f.filename === path);
  if (!target) return;
  await openGitHubDiffForFile(activeGitHubMeta, target, true);
}

function swapLocalDiffSides(): void {
  if (!lastInput || lastInput.sourceKind !== 'local') return;
  const next: DiffInput = {
    ...lastInput,
    left: lastInput.right,
    right: lastInput.left,
    title: `${lastInput.right.label} ↔ ${lastInput.left.label}`
  };
  void openMarkdownDiff(next, { update: true, preserveScroll: false });
}

const diffHost: DiffHost = {
  renderMarkdownFragment: renderMarkdownFragmentForDiff,
  renderMath: scope => renderMath(scope),
  renderEmoji: scope => renderEmoji(scope),
  renderDiagrams: renderDiffDiagrams,
  highlightCode: (code, lang) => highlightCodeSyntax(code, lang),
  lexMarkdown: body => (typeof marked !== 'undefined' && typeof marked.lexer === 'function' ? marked.lexer(body) : []),
  getAppearance: () => (state.appearance === 'dark' ? 'dark' : 'light'),
  getLang: () => getLang(),
  t: (key, params) => t(key as Parameters<typeof t>[0], params),
  toast: (message, durationMs) => showToast(message, durationMs),
  onClose: () => {
    lastInput = null;
  },
  onSelectFile: path => selectGitHubDiffFile(path),
  onSwapSides: () => swapLocalDiffSides(),
  onOpenCompareDialog: () => openCompareModal(),
  onOpenTextDiff: () => vscodeOpenTextDiffHandler?.(),
  isVscodeChannel
};

async function ensureDiffLoaded(): Promise<LucivoDiffApi | null> {
  const ok = await loadLibrary('diff');
  if (!ok || !window.LucivoDiff) return null;
  if (configuredInstance !== window.LucivoDiff) {
    window.LucivoDiff.configure(diffHost);
    configuredInstance = window.LucivoDiff;
  }
  return window.LucivoDiff;
}

export async function openMarkdownDiff(
  input: DiffInput,
  opts: { preserveScroll?: boolean; update?: boolean } = {}
): Promise<boolean> {
  const api = await ensureDiffLoaded();
  if (!api) {
    showToast(t('diff.loadFailedToast'), 4000);
    return false;
  }
  lastInput = input;
  if (opts.update) {
    await api.update(input, { preserveScroll: opts.preserveScroll });
  } else {
    await api.open(input);
  }
  return true;
}

export function closeDiffView(): void {
  if (window.LucivoDiff?.isOpen()) {
    window.LucivoDiff.close();
  }
}

export function isDiffViewOpen(): boolean {
  return Boolean(window.LucivoDiff?.isOpen());
}

export function refreshDiffTheme(): void {
  if (window.LucivoDiff?.isOpen()) {
    window.LucivoDiff.refreshTheme();
  }
}

export function refreshDiffLang(): void {
  if (window.LucivoDiff?.isOpen()) {
    window.LucivoDiff.refreshLang();
  }
}

export async function openLocalFilesDiff(leftFile: File, rightFile: File): Promise<boolean> {
  try {
    const [leftBuf, rightBuf] = await Promise.all([leftFile.arrayBuffer(), rightFile.arrayBuffer()]);
    const leftDec = decodeMarkdown(leftBuf);
    const rightDec = decodeMarkdown(rightBuf);
    activeGitHubMeta = null;
    return await openMarkdownDiff({
      sourceKind: 'local',
      title: `${leftFile.name} ↔ ${rightFile.name}`,
      left: { text: leftDec.text, label: leftFile.name, subLabel: leftDec.encoding, baseUrl: null },
      right: { text: rightDec.text, label: rightFile.name, subLabel: rightDec.encoding, baseUrl: null }
    });
  } catch (err) {
    console.error('Failed to read local diff files:', err);
    showToast(t('diff.readFailedToast'), 4500);
    return false;
  }
}

async function openGitHubDiffForFile(
  meta: GitHubDiffMetadata,
  file: GitHubDiffFile,
  isSwitch: boolean
): Promise<boolean> {
  try {
    const pair = await fetchGitHubDiffFilePair(meta, file);
    const leftText = pair.leftBuffer ? decodeMarkdown(pair.leftBuffer).text : '';
    const rightText = pair.rightBuffer ? decodeMarkdown(pair.rightBuffer).text : '';
    const leftLabel = file.status === 'renamed' && file.previousFilename ? file.previousFilename : file.filename;
    const baseSub = meta.baseSha ? meta.baseSha.slice(0, 7) : t('diff.emptySide');
    const headSub = meta.headSha ? meta.headSha.slice(0, 7) : '';

    return await openMarkdownDiff(
      {
        sourceKind: 'github',
        title: `${meta.title} — ${file.filename}`,
        githubUrl: meta.spec.originalUrl,
        activeFilePath: file.filename,
        files: meta.markdownFiles.map(f => ({
          path: f.filename,
          previousPath: f.previousFilename,
          status: f.status,
          additions: f.additions,
          deletions: f.deletions
        })),
        left: {
          text: leftText,
          label: leftLabel,
          subLabel: file.status === 'added' ? t('diff.emptySide') : baseSub,
          baseUrl: pair.leftUrl
        },
        right: {
          text: rightText,
          label: file.filename,
          subLabel: file.status === 'removed' ? t('diff.emptySide') : headSub,
          baseUrl: pair.rightUrl
        }
      },
      { update: isSwitch, preserveScroll: false }
    );
  } catch (err) {
    console.error('Failed to fetch GitHub diff file pair:', err);
    showToast(t('diff.githubFetchFailed'), 4500);
    return false;
  }
}

export async function openGitHubDiffFromUrl(
  validUrl: URL,
  spec: GitHubDiffUrlSpec,
  pushHistory = false
): Promise<boolean> {
  showToast(t('diff.loadingGitHub'));
  try {
    const meta = await fetchGitHubDiffMetadata(spec);
    if (!meta.targetFile) {
      showToast(t('diff.githubNoMarkdown'), 4500);
      return false;
    }
    if (meta.targetNonMarkdownPath) {
      showToast(t('diff.githubNonMdFallback', { path: meta.targetNonMarkdownPath, fallback: meta.targetFile.filename }), 4500);
    }
    activeGitHubMeta = meta;
    const ok = await openGitHubDiffForFile(meta, meta.targetFile, false);
    if (ok) {
      runtime.currentRemoteUrl = validUrl.toString();
      syncBrowserUrl(
        { ...state, lang: getLang(), pageLang: getPageLang() },
        validUrl.toString(),
        'split',
        pushHistory
      );
    }
    return ok;
  } catch (err) {
    console.error('Failed to fetch GitHub diff metadata:', err);
    const msg = err instanceof Error ? err.message : '';
    if (msg === 'GITHUB_RATE_LIMIT') {
      showToast(t('url.githubRateLimit'), 4500);
    } else if (msg === 'GITHUB_NOT_FOUND') {
      showToast(t('diff.githubNotFound'), 4500);
    } else {
      showToast(t('diff.githubFetchFailed'), 4500);
    }
    return false;
  }
}

function updateCompareModalUi(): void {
  const leftName = document.getElementById('diff-left-filename');
  const rightName = document.getElementById('diff-right-filename');
  const startBtn = document.getElementById('diff-compare-start-btn') as HTMLButtonElement | null;
  if (leftName) leftName.textContent = compareDraft.left.name || t('diff.modalUnselected');
  if (rightName) rightName.textContent = compareDraft.right.name || t('diff.modalUnselected');
  const hasLeft = Boolean(compareDraft.left.file || compareDraft.left.text !== null);
  const hasRight = Boolean(compareDraft.right.file || compareDraft.right.text !== null);
  if (startBtn) startBtn.disabled = !(hasLeft && hasRight);
}

export function openCompareModal(): void {
  updateCompareModalUi();
  setModalOpen('diff-compare-modal', true);
}

function closeCompareModal(): void {
  setModalOpen('diff-compare-modal', false);
}

async function resolveDraftSide(side: SelectedLocalSide): Promise<{ text: string; name: string; encoding: string }> {
  if (side.file) {
    const buf = await side.file.arrayBuffer();
    const decoded = decodeMarkdown(buf);
    return { text: decoded.text, name: side.file.name, encoding: decoded.encoding };
  }
  return { text: side.text ?? '', name: side.name || 'untitled.md', encoding: 'UTF-8' };
}

export function setupDiffUi(): void {
  const leftInput = document.getElementById('diff-left-file-input') as HTMLInputElement | null;
  const rightInput = document.getElementById('diff-right-file-input') as HTMLInputElement | null;
  const leftCurrentBtn = document.getElementById('diff-left-use-current');
  const rightCurrentBtn = document.getElementById('diff-right-use-current');
  const swapBtn = document.getElementById('diff-compare-swap-btn');
  const startBtn = document.getElementById('diff-compare-start-btn');
  const cancelBtn = document.getElementById('diff-compare-cancel-btn');
  const closeBtn = document.getElementById('diff-compare-close-btn');

  const bindFile = (inputEl: HTMLInputElement | null, sideKey: 'left' | 'right') => {
    inputEl?.addEventListener('change', () => {
      const file = inputEl.files?.[0];
      inputEl.value = '';
      if (!file) return;
      if (!DROPPABLE_FILE_PATTERN.test(file.name)) {
        showToast(t('drop.invalidFileToast'));
        return;
      }
      compareDraft[sideKey] = { file, text: null, name: file.name };
      updateCompareModalUi();
    });
  };
  bindFile(leftInput, 'left');
  bindFile(rightInput, 'right');

  const bindUseCurrent = (btn: HTMLElement | null, sideKey: 'left' | 'right') => {
    btn?.addEventListener('click', () => {
      const editor = document.getElementById('markdown-editor') as HTMLTextAreaElement | null;
      compareDraft[sideKey] = {
        file: null,
        text: editor?.value ?? '',
        name: runtime.currentFileName || 'untitled.md'
      };
      updateCompareModalUi();
    });
  };
  bindUseCurrent(leftCurrentBtn, 'left');
  bindUseCurrent(rightCurrentBtn, 'right');

  swapBtn?.addEventListener('click', () => {
    const tmp = compareDraft.left;
    compareDraft.left = compareDraft.right;
    compareDraft.right = tmp;
    updateCompareModalUi();
  });

  startBtn?.addEventListener('click', async () => {
    try {
      const [left, right] = await Promise.all([
        resolveDraftSide(compareDraft.left),
        resolveDraftSide(compareDraft.right)
      ]);
      closeCompareModal();
      activeGitHubMeta = null;
      await openMarkdownDiff({
        sourceKind: 'local',
        title: `${left.name} ↔ ${right.name}`,
        left: { text: left.text, label: left.name, subLabel: left.encoding, baseUrl: null },
        right: { text: right.text, label: right.name, subLabel: right.encoding, baseUrl: null }
      });
    } catch (err) {
      console.error('Failed to open local diff:', err);
      showToast(t('diff.readFailedToast'), 4500);
    }
  });

  cancelBtn?.addEventListener('click', closeCompareModal);
  closeBtn?.addEventListener('click', closeCompareModal);

  registerEscapeHandler('diff-compare-modal', 94, () => {
    const modal = document.getElementById('diff-compare-modal');
    if (modal && !modal.classList.contains('hidden')) {
      closeCompareModal();
      return true;
    }
    return false;
  });

  registerEscapeHandler('diff-overlay', 85, () => {
    if (isDiffViewOpen() && !document.documentElement.classList.contains('is-vscode-diff-panel')) {
      closeDiffView();
      return true;
    }
    return false;
  });

  onLangChange(() => {
    refreshDiffLang();
  });
}
