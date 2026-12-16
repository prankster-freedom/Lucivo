// Visual モードのデザインスタイルパック（css/styles/<id>.css）を必要なスタイルのみ動的読み込みする。
// - Web 版 / スタンドアロン版: 選択されたスタイルの css/styles/<id>.css のみ <link> で遅延ロードする。
// - VS Code 拡張版: 拡張ホストへダウンロード・キャッシュ取得を依頼し、返された Webview URI から読み込む。
import { assetUrl } from './asset-url';
import { VISUAL_STYLE_KEYS } from './themes';

export type VscodeStylePackRequester = (styleId: string) => Promise<{ ok: boolean; cssUri?: string | null; error?: string }>;

let vscodeStylePackRequester: VscodeStylePackRequester | null = null;
const loadedStyles = new Set<string>();
const pendingLoads = new Map<string, Promise<boolean>>();

export function setVscodeStylePackRequester(requester: VscodeStylePackRequester | null): void {
  vscodeStylePackRequester = requester;
}

export function clearLoadedStylePacks(): void {
  loadedStyles.clear();
  pendingLoads.clear();
  if (typeof document !== 'undefined') {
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
    } else {
      href = assetUrl(`./css/styles/${styleId}.css`);
    }
    const ok = await loadStylePackLink(styleId, href);
    if (!ok) return false;
    loadedStyles.add(styleId);
    applyLoadedPackToStage(styleId);
    return true;
  })();

  pendingLoads.set(styleId, task);
  return task.finally(() => {
    pendingLoads.delete(styleId);
  });
}
