// Visual モードのデザインスタイルパック（css/styles/<id>.css）を必要なスタイルのみ動的読み込みする。
// - Web 版 / スタンドアロン版: 選択されたスタイルの css/styles/<id>.css のみ <link> で遅延ロードする。
// - VS Code 拡張版: 拡張ホストへダウンロード・キャッシュ取得を依頼し、返された Webview URI から読み込む。
import { assetUrl } from './asset-url';
import { loadLibrary } from './library-loader';
import { VISUAL_STYLE_KEYS } from './themes';

export interface StylePackJxlUrls {
  backdrop?: string | null;
  surface?: string | null;
}

export type VscodeStylePackRequester = (styleId: string) => Promise<{
  ok: boolean;
  cssUri?: string | null;
  jxlUrls?: StylePackJxlUrls | null;
  error?: string;
}>;

// JXL 質感・空間アートワーク素材（assets/styles/<id>/{backdrop,surface}.jxl）を持つスタイル
const JXL_TEXTURE_STYLE_IDS = new Set<string>([
  'glassmorphism',
  'bento',
  'neumorphism',
  'cyberpunk',
  'cottagecore',
  'pixel',
  'minimalism',
  'japandi',
  'wabisabi'
]);

// ネイティブ JXL 描画可否を判定する最小有効 JXL プローブ（32x32 lossless JXL, 96 bytes）
const JXL_PROBE_DATA_URI =
  'data:image/jxl;base64,/wpHwEoICBAAVAFLKDQWvnwkzikoKCglRABOFmIMTqKUFOPEuWO4/QVkAAAwTrugADQ4SoHgRxcAp0Mpp1yctj6WgkeOS2KAkeETFscefgndiEKF7ptzokXhFkfjEbs1';

let vscodeStylePackRequester: VscodeStylePackRequester | null = null;
const loadedStyles = new Set<string>();
const pendingLoads = new Map<string, Promise<boolean>>();
const hydratedJxlStyles = new Set<string>();
const allocatedBlobUrls: string[] = [];
let nativeJxlSupportPromise: Promise<boolean> | null = null;

function detectNativeJxlSupport(): Promise<boolean> {
  if (nativeJxlSupportPromise) return nativeJxlSupportPromise;
  if (typeof Image === 'undefined') {
    nativeJxlSupportPromise = Promise.resolve(false);
    return nativeJxlSupportPromise;
  }
  nativeJxlSupportPromise = new Promise<boolean>(resolve => {
    const img = new Image();
    img.onload = () => resolve(img.naturalWidth > 0);
    img.onerror = () => resolve(false);
    img.src = JXL_PROBE_DATA_URI;
  });
  return nativeJxlSupportPromise;
}

function setStyleJxlCssVars(styleId: string, urls: StylePackJxlUrls): void {
  if (typeof document === 'undefined' || !document.documentElement) return;
  const rootStyle = document.documentElement.style;
  if (urls.backdrop) {
    rootStyle.setProperty(`--vs-jxl-${styleId}-backdrop`, `url("${urls.backdrop}")`);
  }
  if (urls.surface) {
    rootStyle.setProperty(`--vs-jxl-${styleId}-surface`, `url("${urls.surface}")`);
  }
}

function resolvePageAssetUrl(relPath: string): string {
  const pathFromPage = assetUrl(relPath);
  try {
    const base = (typeof document !== 'undefined' && document.baseURI)
      || (typeof window !== 'undefined' && window.location ? window.location.href : '');
    if (base) return new URL(pathFromPage, base).href;
  } catch {
    // baseURI から解決できないテスト環境等では相対パスをそのまま返す
  }
  return pathFromPage;
}

async function hydrateWebStylePackJxl(styleId: string): Promise<void> {
  if (!JXL_TEXTURE_STYLE_IDS.has(styleId) || hydratedJxlStyles.has(styleId)) return;
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  hydratedJxlStyles.add(styleId);

  try {
    const nativeSupported = await detectNativeJxlSupport();
    const backdropUrlResolved = resolvePageAssetUrl(`./assets/styles/${styleId}/backdrop.jxl`);
    const surfaceUrlResolved = resolvePageAssetUrl(`./assets/styles/${styleId}/surface.jxl`);

    if (nativeSupported) {
      setStyleJxlCssVars(styleId, { backdrop: backdropUrlResolved, surface: surfaceUrlResolved });
      return;
    }

    // file://（スタンドアロン ZIP 版）かつ JXL 非対応ブラウザでは WASM fetch を行わず CSS フォールバック層を使う
    if (window.location && window.location.protocol === 'file:') return;
    if (typeof fetch !== 'function') return;

    const decoderLoaded = await loadLibrary('jxlDecoder');
    if (!decoderLoaded || !window.LucivoJxlDecoder) return;

    const decodeOne = async (url: string): Promise<string | null> => {
      const res = await fetch(url);
      if (!res.ok) return null;
      const bytes = await res.arrayBuffer();
      const blobUrl = await window.LucivoJxlDecoder!.decodeJxlBytesToBlobUrl(bytes);
      if (blobUrl) allocatedBlobUrls.push(blobUrl);
      return blobUrl;
    };

    const [backdropUrl, surfaceUrl] = await Promise.all([
      decodeOne(backdropUrlResolved),
      decodeOne(surfaceUrlResolved)
    ]);
    setStyleJxlCssVars(styleId, { backdrop: backdropUrl, surface: surfaceUrl });
  } catch {
    // デコード失敗時は CSS グラデーション＋SVG マスク層へ静かにフォールバックする
  }
}

export function setVscodeStylePackRequester(requester: VscodeStylePackRequester | null): void {
  vscodeStylePackRequester = requester;
}

export function clearLoadedStylePacks(): void {
  loadedStyles.clear();
  pendingLoads.clear();
  hydratedJxlStyles.clear();
  if (typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
    while (allocatedBlobUrls.length > 0) {
      const u = allocatedBlobUrls.pop();
      if (u) URL.revokeObjectURL(u);
    }
  }
  if (typeof document !== 'undefined') {
    if (document.documentElement) {
      for (const id of JXL_TEXTURE_STYLE_IDS) {
        document.documentElement.style.removeProperty(`--vs-jxl-${id}-backdrop`);
        document.documentElement.style.removeProperty(`--vs-jxl-${id}-surface`);
      }
    }
    document.querySelectorAll('link[rel="stylesheet"][data-style-pack]').forEach(el => el.remove());
    document.querySelectorAll('#visual-stage-container .exhibition-wrap[data-style-pack]').forEach(el => {
      el.removeAttribute('data-style-pack');
    });
  }
}

export function isStylePackLoaded(styleId: string): boolean {
  return loadedStyles.has(styleId);
}

export function syncActiveStylePackAttr(wrap: Element | null, styleId: string): void {
  if (!wrap) return;
  if (loadedStyles.has(styleId)) {
    wrap.setAttribute('data-style-pack', styleId);
  } else {
    wrap.removeAttribute('data-style-pack');
  }
}

function loadStylePackLink(styleId: string, href: string): Promise<boolean> {
  if (typeof document === 'undefined' || !document.head) return Promise.resolve(false);
  const existing = document.querySelector(`link[rel="stylesheet"][data-style-pack="${styleId}"]`) as HTMLLinkElement | null;
  if (existing && existing.getAttribute('href') === href) {
    if (existing.dataset.loaded === '1') return Promise.resolve(true);
    return new Promise(resolve => {
      existing.addEventListener('load', () => resolve(true), { once: true });
      existing.addEventListener('error', () => resolve(false), { once: true });
    });
  }
  if (existing) existing.remove();
  return new Promise(resolve => {
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = href;
    link.dataset.stylePack = styleId;
    link.addEventListener('load', () => {
      link.dataset.loaded = '1';
      resolve(true);
    }, { once: true });
    link.addEventListener('error', () => {
      link.remove();
      resolve(false);
    }, { once: true });
    document.head.appendChild(link);
  });
}

function applyLoadedPackToStage(styleId: string): void {
  if (typeof document === 'undefined') return;
  const wrap = document.querySelector(`#visual-stage-container .exhibition-wrap.vs-theme-${styleId}`);
  if (wrap) wrap.setAttribute('data-style-pack', styleId);
}

export function ensureStylePack(styleId: string): Promise<boolean> {
  if (!VISUAL_STYLE_KEYS.includes(styleId)) return Promise.resolve(false);
  if (loadedStyles.has(styleId)) {
    applyLoadedPackToStage(styleId);
    return Promise.resolve(true);
  }
  const running = pendingLoads.get(styleId);
  if (running) return running;

  const isVscode = typeof __LUCIVO_CHANNEL__ !== 'undefined' && __LUCIVO_CHANNEL__ === 'vscode';
  const task = (async () => {
    let href: string | null = null;
    if (isVscode) {
      if (!vscodeStylePackRequester) return false;
      const res = await vscodeStylePackRequester(styleId);
      if (!res || !res.ok || !res.cssUri) return false;
      href = res.cssUri;
      if (res.jxlUrls) {
        hydratedJxlStyles.add(styleId);
        setStyleJxlCssVars(styleId, res.jxlUrls);
      }
    } else {
      href = assetUrl(`./css/styles/${styleId}.css`);
    }
    const ok = await loadStylePackLink(styleId, href);
    if (!ok) return false;
    loadedStyles.add(styleId);
    applyLoadedPackToStage(styleId);
    if (!isVscode) {
      void hydrateWebStylePackJxl(styleId);
    }
    return true;
  })();

  pendingLoads.set(styleId, task);
  return task.finally(() => {
    pendingLoads.delete(styleId);
  });
}
