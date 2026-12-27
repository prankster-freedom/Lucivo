import { t } from '../i18n';

export interface LocalImageFolder {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  getFile: (path: string) => Promise<any>;
  getImageUrl?: (path: string) => string;
}

export interface LocalImageResolver {
  readonly samplesDir: string;
  getOpenedFolder: () => LocalImageFolder | null;
  getCurrentFolderPath: () => string | null;
  getCurrentSampleFile: () => string | null;
  getCurrentRemoteFetchUrl: () => string | null;
  hasRawHtmlBlocks: () => boolean;
  getCachedImageUrl: (folderPath: string) => string | null;
  getFolderImageUrl: (folder: LocalImageFolder, folderPath: string) => Promise<string | null>;
  folderDirOf: (path: string) => string;
  resolveFolderPath: (base: string, src: string) => string | null;
  onImageDecoded?: (img: HTMLImageElement) => void;
}

export interface JxlFallbackRequest {
  img: HTMLImageElement;
  src: string;
  folderSrc: string | null;
  originalSrc: string | null;
}

export type JxlFallbackDecoder = (req: JxlFallbackRequest) => Promise<string | null>;

let activeResolver: LocalImageResolver | null = null;
let jxlFallbackDecoder: JxlFallbackDecoder | null = null;

export function setJxlFallbackDecoder(decoder: JxlFallbackDecoder | null): void {
  jxlFallbackDecoder = decoder;
}

export function isJxlImageSource(value: string | null | undefined): boolean {
  const s = String(value || '').trim();
  if (!s) return false;
  if (/^data:image\/jxl[;,]/i.test(s)) return true;
  const clean = s.split('#')[0].split('?')[0];
  return /\.jxl$/i.test(clean);
}

function isJxlImageElement(img: HTMLImageElement): boolean {
  return (
    isJxlImageSource(img.getAttribute('data-folder-src'))
    || isJxlImageSource(img.getAttribute('data-original-src'))
    || isJxlImageSource(img.getAttribute('src'))
  );
}

export function toLocalImageUrl(value: string | null | undefined): string | null {
  const src = String(value || '').trim().replace(/%5C/gi, '/').replace(/\\/g, '/');
  // C:/… または C:\…（Windows のドライブ名で始まる絶対パス）
  if (/^[a-z]:\//i.test(src)) return `file:///${src}`;
  // \\server\share\…（Windows のネットワーク上のパス）
  if (/^\/\/[^/]/.test(src) && /%5C|\\/i.test(String(value))) return `file:${src}`;
  if (/^file:\/\//i.test(src)) return src;
  return null;
}

// 相対パスか（URL の形式も、/ で始まる絶対パスもない）
export function isRelativeSrc(src: string | null | undefined): boolean {
  return Boolean(src) && !/^[a-z][a-z0-9+.-]*:|^[/#]/i.test(src as string);
}

// 読み込めない画像の代わりに置く枠（DD-MARKDOWN-051）。hint は添える案内（なければ省く）
export function makeMissingImageBox(src: string, alt: string | null, hint: string): HTMLSpanElement {
  const box = document.createElement('span');
  box.className = 'img-missing';
  box.setAttribute('role', 'img');
  box.setAttribute('aria-label', t('render.missingImageAria', { target: alt || src }));
  const title = document.createElement('span');
  title.className = 'img-missing-title';
  title.textContent = t('render.missingImageTitle');
  const path = document.createElement('span');
  path.className = 'img-missing-path';
  path.textContent = src || t('render.missingImageNoPath');
  box.append(title, path);
  if (hint) {
    const note = document.createElement('span');
    note.className = 'img-missing-hint';
    note.textContent = hint;
    box.append(note);
  }
  return box;
}

// DOMPurify の既定は file: の URL を許さず、src ごと消す（DD-MARKDOWN-050）。画像の src に限って、
// ローカルのパスを file:// の URL に直して残す。リンク（a の href）の file: は、今までどおり消す。
// フォルダから開いた文書の相対パスは、フォルダの中のパスを data-folder-src に移し、描画の後に読み込む（DD-FILEIO-050）
export function setupLocalImages(resolver: LocalImageResolver): void {
  activeResolver = resolver;

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  DOMPurify.addHook('uponSanitizeAttribute', (node: Element, data: any) => {
    if (node.nodeName !== 'IMG' || data.attrName !== 'src') return;
    const currentResolver = activeResolver || resolver;
    const openedFolder = currentResolver.getOpenedFolder();
    const currentFolderPath = currentResolver.getCurrentFolderPath();
    const inFolder = openedFolder && currentFolderPath !== null && isRelativeSrc(data.attrValue);
    const folderPath = inFolder
      ? currentResolver.resolveFolderPath(currentResolver.folderDirOf(currentFolderPath), data.attrValue)
      : null;
    if (inFolder && folderPath === null) {
      // フォルダの外を指す相対パス（../ が多すぎる）は、フォルダからは読めない
      node.setAttribute('data-folder-src', data.attrValue);
      node.setAttribute('data-folder-outside', '');
      data.keepAttr = false;
      return;
    }
    if (folderPath !== null) {
      node.setAttribute('data-folder-src', folderPath);
      const cached = currentResolver.getCachedImageUrl(folderPath);
      if (typeof cached === 'string') {
        // 読み込み済みの画像は、描き直しのたびに読み直さず、ちらつかないよう、すぐに表示する
        node.setAttribute('src', cached);
        data.attrValue = cached;
        data.forceKeepAttr = true;
      } else {
        // src を残すと index.html のフォルダを基準に読みに行き、読み込めない表示が一瞬出る
        data.keepAttr = false;
      }
      return;
    }
    // 同梱サンプルの相対パスは、samples フォルダからの相対パスにする（index.html から見たパス。DD-FILEIO-053）
    if (currentResolver.getCurrentSampleFile() && isRelativeSrc(data.attrValue)) {
      const samplePath = currentResolver.resolveFolderPath('', data.attrValue);
      if (samplePath === null) return;
      const sampleUrl = `${currentResolver.samplesDir}/${samplePath.split('/').map(encodeURIComponent).join('/')}`;
      node.setAttribute('src', sampleUrl);
      data.attrValue = sampleUrl;
      data.forceKeepAttr = true;
      return;
    }
    // 公開 URL で開いた単一文書（および VS Code Webview）の相対パスは、取得元の基準 URL から絶対 URL へ解決する（FR-FILEIO-013, #280）
    const remoteFetchUrl = currentResolver.getCurrentRemoteFetchUrl();
    if (remoteFetchUrl && isRelativeSrc(data.attrValue)) {
      try {
        const resolved = new URL(data.attrValue, remoteFetchUrl);
        if (resolved.protocol === 'http:' || resolved.protocol === 'https:') {
          const resolvedStr = resolved.toString();
          node.setAttribute('data-original-src', data.attrValue);
          node.setAttribute('src', resolvedStr);
          data.attrValue = resolvedStr;
          data.forceKeepAttr = true;
          return;
        }
      } catch (_) {}
    }
    const url = toLocalImageUrl(data.attrValue);
    if (!url) return;
    // forceKeepAttr を立てると、DOMPurify は attrValue を書き戻さずに次の属性へ進むため、ここで書き換える
    node.setAttribute('src', url);
    data.attrValue = url;
    data.forceKeepAttr = true;
  });

  // 読み込めない画像は、代わりの文字（alt）だけが細く出て気づきにくいため、読み込めないことと src を示す（DD-MARKDOWN-051）。
  // error は泡立たないため、キャプチャの段階で受け取る
  document.addEventListener('error', event => {
    const img = event.target;
    if (!(img instanceof HTMLImageElement) || !img.closest('#preview-scroll, #diff-overlay')) return;
    const displaySrc = img.getAttribute('data-folder-src')
      || img.getAttribute('data-original-src')
      || img.getAttribute('src')
      || '';
    // 相対パスは、ファイルを開いた場合、ブラウザの制約で Markdown ファイルの場所を基準にできない（DD-MARKDOWN-052）
    const hint = isRelativeSrc(displaySrc)
      && !img.hasAttribute('data-folder-src')
      && !img.hasAttribute('data-original-src')
      ? t('render.missingImageRelativeHint')
      : '';

    const decoder = jxlFallbackDecoder;
    if (decoder && isJxlImageElement(img) && !img.hasAttribute('data-jxl-fallback-attempted')) {
      img.setAttribute('data-jxl-fallback-attempted', '1');
      const req: JxlFallbackRequest = {
        img,
        src: img.getAttribute('src') || '',
        folderSrc: img.getAttribute('data-folder-src'),
        originalSrc: img.getAttribute('data-original-src')
      };
      void decoder(req)
        .then(decodedUrl => {
          if (!img.isConnected) return;
          if (decodedUrl) {
            img.addEventListener('load', () => {
              activeResolver?.onImageDecoded?.(img);
            }, { once: true });
            img.setAttribute('src', decodedUrl);
          } else {
            img.replaceWith(makeMissingImageBox(displaySrc, img.getAttribute('alt'), hint));
          }
        })
        .catch(() => {
          if (img.isConnected) {
            img.replaceWith(makeMissingImageBox(displaySrc, img.getAttribute('alt'), hint));
          }
        });
      return;
    }

    img.replaceWith(makeMissingImageBox(displaySrc, img.getAttribute('alt'), hint));
  }, true);
}

// フォルダから開いた文書の相対パスの画像を、フォルダから読んで表示する（DD-FILEIO-050）
export function resolveFolderImages(container: Element | null): void {
  const resolver = activeResolver;
  if (!resolver || !container) return;
  const folder = resolver.getOpenedFolder();
  if (!folder) return;
  const targets: HTMLImageElement[] = [];
  if (container.matches('img[data-folder-src]:not([src])')) {
    targets.push(container as HTMLImageElement);
  }
  container.querySelectorAll<HTMLImageElement>('img[data-folder-src]:not([src])').forEach(img => targets.push(img));
  targets.forEach(async img => {
    const path = img.getAttribute('data-folder-src') || '';
    if (img.hasAttribute('data-folder-outside')) {
      img.replaceWith(makeMissingImageBox(path, img.getAttribute('alt'), t('render.missingImageOutsideHint')));
      return;
    }
    const url = await resolver.getFolderImageUrl(folder, path);
    // 待っている間にフォルダを閉じた・描き直した場合は何もしない
    if (!img.isConnected || folder !== resolver.getOpenedFolder()) return;
    if (url) img.setAttribute('src', url);
    else img.replaceWith(makeMissingImageBox(path, img.getAttribute('alt'), t('render.missingImageNotFoundHint')));
  });
}

// 表（table）が親コンテナやスラブの枠をはみ出さないよう、横スクロール可能な .table-container で包む（DD-MARKDOWN-028）
// Markdown が作る表は、Marked のレンダラーが最初から包んで出力する（block-renderers.ts, #287）。
// この関数は、Markdown に直接書かれた HTML の <table> がある文書のためだけに残す
export function wrapTables(container: Element | null): void {
  if (!container || !activeResolver?.hasRawHtmlBlocks()) return;
  container.querySelectorAll('table').forEach(table => {
    if (table.parentElement && table.parentElement.classList.contains('table-container')) return;
    const wrapper = document.createElement('div');
    wrapper.className = 'table-container';
    table.before(wrapper);
    wrapper.appendChild(table);
  });
}
