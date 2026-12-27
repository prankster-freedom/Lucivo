import { assetUrl } from './asset-url';

// 図のキャッシュ上限。18 図のサンプルで主要モードを切り替えても溢れない件数とする
export const DIAGRAM_CACHE_LIMIT = 200;

// 上限件数を超えたら最も長く使われていない項目を捨てる LRU キャッシュ
export class LruCache<K = string, V = unknown> extends Map<K, V> {
  private readonly maxSize: number;

  constructor(maxSize: number) {
    super();
    this.maxSize = maxSize;
  }

  get(key: K): V | undefined {
    if (!super.has(key)) return undefined;
    const value = super.get(key) as V;
    super.delete(key);
    super.set(key, value);
    return value;
  }

  set(key: K, value: V): this {
    if (super.has(key)) {
      super.delete(key);
    } else if (this.size >= this.maxSize) {
      const oldestKey = this.keys().next().value;
      if (oldestKey !== undefined) super.delete(oldestKey);
    }
    return super.set(key, value);
  }
}

export interface FitCacheEntry {
  readableWidth: number;
  maxWidth: number;
  naturalWidth: number;
  viewBox: { x: number; y: number; width: number; height: number } | null;
}

export const svgCache = new LruCache<string, string>(DIAGRAM_CACHE_LIMIT);
export const lkgCache = new LruCache<string, string>(DIAGRAM_CACHE_LIMIT);
export const fitCache = new LruCache<string, FitCacheEntry>(DIAGRAM_CACHE_LIMIT);
export const mathCache = new Map<string, string>();

export interface LibrarySpec {
  script: string;
  style?: string;
  global: string;
}

// 図・数式がない文書では読み込まないライブラリ（NFR-006）
export const LIBRARIES: Record<string, LibrarySpec> = {
  mermaid: { script: './vendor/mermaid.min.js', global: 'mermaid' },
  katex: {
    script: './vendor/katex/katex.min.js',
    style: './vendor/katex/katex.min.css',
    global: 'katex'
  },
  // Visualモードの舞台演出（FR-STAGE-001, FR-STAGE-002）。高速モードの起動には読み込まない（NFR-006）
  stage: { script: './js/stage.js', global: 'LucivoStage' },
  // file:// 直開き時の同梱サンプル読み込みフォールバック（FR-FILEIO-003）。サンプルを選んだときだけ読み込む（NFR-006）
  samples: { script: './samples/samples-data.js', global: 'LUCIVO_SAMPLES' },
  // Markdown の整形（FR-FILEIO-006, DD-FILEIO-080）。文書を読み込むときと「今の文書を整える」のときだけ読み込む（NFR-006）
  formatter: { script: './js/formatter.js', global: 'LucivoFormatter' },
  // 絵文字ショートコードの対応表（FR-MARKDOWN-009, DD-MARKDOWN-069〜071）。ショートコードを含む文書を描くときだけ読み込む（NFR-006）
  emoji: { script: './js/emoji.js', global: 'LucivoEmoji' },
  // Structurizr（C4 モデル）描画エンジン（FR-STRUCTURIZR-001〜004, ARC-STRUCTURIZR-002）。Web 版・VS Code 拡張版でビルドし、対象ブロックを含む文書でのみ読み込む
  structurizr: { script: './js/structurizr.js', global: 'LucivoStructurizr' },
  // PlantUML ユースケース図描画エンジン（FR-PLANTUML-001, ARC-PLANTUML-002）。対象ブロックを含む文書でのみ遅延読み込みする
  plantuml: { script: './js/plantuml.js', global: 'LucivoPlantUml' },
  // Mermaid 手動レイアウト調整・二層保存エンジン（FR-MERMAID-011, ARC-MERMAID-008）。Mermaid 図を含む文書でのみ並列遅延読み込みする
  mermaidLayout: { script: './js/mermaid-layout.js', global: 'LucivoMermaidLayout' },
  // PDF to Markdown 変換クライアント（FR-PDF2MD-004〜007, ARC-PDF2MD-005）。Web 版のみで初回 PDF 変換時に遅延読み込みする
  pdf2md: { script: './js/pdf2md.js', global: 'LucivoPdf2Md' },
  // JPEG XL フォールバックデコーダ（FR-PDF2MD-002）。非対応ブラウザで .jxl 画像の表示が失敗したときだけ遅延読み込みする
  jxlDecoder: { script: './js/jxl-decoder.js', global: 'LucivoJxlDecoder' },
  // 意味的 Markdown 差分比較エンジン & UI（FR-DIFF-001〜008, ARC-DIFF-001）。差分起動時のみ遅延読み込みする
  diff: { script: './js/diff.js', global: 'LucivoDiff' }
};
export const libraryLoads = new Map<string, Promise<boolean>>();

// 書き出した HTML はアプリの外へ持ち出すため、同梱ファイルの相対パスを CDN の URL に置き換える（DD-DELIVERY-012）
export const EXPORT_URLS: Record<string, string> = {
  './vendor/fonts/fonts.css': 'https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500;600;700&family=Noto+Sans+JP:wght@400;500;600;700&family=Plus+Jakarta+Sans:wght@600;700;800&display=swap',
  './vendor/marked.min.js': 'https://cdn.jsdelivr.net/npm/marked@18.4.4/lib/marked.umd.js',
  './vendor/purify.min.js': 'https://cdn.jsdelivr.net/npm/dompurify@3.5.2/dist/purify.min.js',
  './vendor/mermaid.min.js': 'https://cdn.jsdelivr.net/npm/mermaid@12.4.1/dist/mermaid.min.js',
  './vendor/katex/katex.min.js': 'https://cdn.jsdelivr.net/npm/katex@0.19.3/dist/katex.min.js',
  './vendor/katex/katex.min.css': 'https://cdn.jsdelivr.net/npm/katex@0.19.3/dist/katex.min.css'
};

// CSS も <head> に入れるため、HTML エクスポート（outerHTML）にも含まれる
export function loadLibrary(name: string): Promise<boolean> {
  const lib = LIBRARIES[name];
  if (!lib) return Promise.resolve(false);
  const win = window as unknown as Record<string, unknown>;
  if (win[lib.global]) return Promise.resolve(true);
  if (!libraryLoads.has(name)) {
    libraryLoads.set(name, new Promise<boolean>(resolve => {
      if (lib.style) {
        const link = document.createElement('link');
        link.rel = 'stylesheet';
        link.href = assetUrl(lib.style);
        document.head.appendChild(link);
      }
      const script = document.createElement('script');
      // 言語別のページ（/ja/・/en/）では 1 階層上のアセットを読む（ARC-DELIVERY-009）
      script.src = assetUrl(lib.script);
      script.onload = () => resolve(Boolean(win[lib.global]));
      script.onerror = () => {
        console.warn(`Failed to load ${name}`);
        resolve(false);
      };
      document.head.appendChild(script);
    }));
  }
  return libraryLoads.get(name) as Promise<boolean>;
}
