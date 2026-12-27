// 差分比較ドメイン（DIFF）の公開契約・型定義（ARC-DIFF-001, FR-DIFF-001〜008）。
// 本体（src/ts/ui/diff-host.ts）と遅延バンドル（js/diff.js）はこの契約のみで接続する。

export interface DiffSideInput {
  text: string;
  label: string;
  subLabel?: string;
  baseUrl?: string | null;
}

export interface DiffFileItem {
  path: string;
  previousPath?: string;
  status: 'added' | 'modified' | 'removed' | 'renamed';
  additions?: number;
  deletions?: number;
}

export interface DiffInput {
  left: DiffSideInput;
  right: DiffSideInput;
  title?: string;
  sourceKind: 'local' | 'github' | 'vscode';
  files?: DiffFileItem[];
  activeFilePath?: string | null;
  githubUrl?: string | null;
}

export type DiffDiagramKind = 'mermaid' | 'gitgraph' | 'structurizr' | 'plantuml';

export interface DiffDiagramSlot {
  id: string;
  side: 'left' | 'right';
  kind: DiffDiagramKind;
  code: string;
  initialViewKey?: string;
  plantUmlKind?: 'usecase' | 'package';
  gitGraphMode?: 'mermaid' | 'commands';
  gitGraphMainBranch?: string;
}

export interface DiffHost {
  renderMarkdownFragment: (markdown: string, baseUrl: string | null) => string;
  renderMath: (scope: HTMLElement) => void;
  renderEmoji: (scope: HTMLElement) => void;
  renderDiagrams: (scope: HTMLElement, slots: DiffDiagramSlot[]) => Promise<void>;
  highlightCode: (code: string, lang: string) => string;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  lexMarkdown: (body: string) => any[];
  getAppearance: () => 'light' | 'dark';
  getLang: () => 'ja' | 'en';
  t: (key: string, params?: Record<string, string | number>) => string;
  toast: (message: string, durationMs?: number) => void;
  onClose: () => void;
  onSelectFile?: (path: string) => Promise<void>;
  onSwapSides?: () => void;
  onOpenCompareDialog?: () => void;
  onOpenTextDiff?: () => void;
  isVscodeChannel: () => boolean;
}

export interface LucivoDiffApi {
  configure: (host: DiffHost) => void;
  open: (input: DiffInput) => Promise<void>;
  update: (input: DiffInput, opts?: { preserveScroll?: boolean }) => Promise<void>;
  close: () => void;
  isOpen: () => boolean;
  refreshTheme: () => void;
  refreshLang: () => void;
}
