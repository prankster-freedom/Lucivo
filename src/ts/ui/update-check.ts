// 起動時の案内の「更新を確認」（FR-WORKSPACE-009, DD-WORKSPACE-030〜032）
// ボタンを押したときだけ GitHub の最新リリースを問い合わせる。押さなければ通信しない（NFR-008）
import { escapeHtml } from '../utils/escape';
import { showToast } from './toast';
import { t } from '../i18n';

// ビルド時に package.json の version を埋め込む（tools/build-app.cjs の define）
declare const __LUCIVO_VERSION__: string;
export const APP_VERSION: string = typeof __LUCIVO_VERSION__ === 'string' ? __LUCIVO_VERSION__ : '0.0.0';

export const LATEST_RELEASE_API = 'https://api.github.com/repos/prankster-freedom/Lucivo/releases/latest';
export const CANARY_RELEASE_API = 'https://api.github.com/repos/prankster-freedom/Lucivo/releases?per_page=10';
// 取得に失敗したときの案内先（リリースの一覧）
const RELEASES_URL = 'https://github.com/prankster-freedom/Lucivo/releases';
const TIMEOUT_MS = 10000;

interface ReleaseRecord {
  tag_name?: unknown;
  name?: unknown;
  html_url?: unknown;
  prerelease?: unknown;
  draft?: unknown;
}

type CheckResult =
  | { kind: 'checking' }
  | { kind: 'latest'; version: string }
  | { kind: 'newer'; version: string; url: string }
  | { kind: 'error' };

// 案内は描画のたびに作り直すため、結果を覚えておき、描画の後に書き戻す
let lastResult: CheckResult | null = null;

// 埋め込まれた版が Canary（X.Y.P-canary ...）かどうかを判定する（FR-WORKSPACE-009・015）
export function isCanaryBuild(ver: string = APP_VERSION): boolean {
  return typeof ver === 'string' && ver.includes('-canary');
}

// 正式版のタグ（lucivo-v0.7.0 など）から版番号を取り出す。取り出せなければ null
export function parseReleaseVersion(tag: string): string | null {
  const m = /(\d+)\.(\d+)\.(\d+)/.exec(tag || '');
  return m ? `${m[1]}.${m[2]}.${m[3]}` : null;
}

// Canary プレリリースの題名（Lucivo Canary 1.4.261213032-canary (build id: ...)）から版表記を取り出す
export function parseCanaryReleaseVersion(text: string): string | null {
  const m = /(\d+\.\d+\.\d+-canary)\b/.exec(text || '');
  return m ? m[1] : null;
}

export function resolveReleaseApiUrl(ver: string = APP_VERSION): string {
  return isCanaryBuild(ver) ? CANARY_RELEASE_API : LATEST_RELEASE_API;
}

// releases 一覧配列（Canary）または単一リリースオブジェクト（正式版）から対象リリースを選ぶ
export function pickTargetRelease(data: ReleaseRecord | ReleaseRecord[] | null | undefined, canary: boolean = isCanaryBuild()): ReleaseRecord | null {
  if (!data || typeof data !== 'object') return null;
  if (Array.isArray(data)) {
    if (!canary) return data.find(r => r && !r.prerelease && !r.draft) || null;
    return data.find(r => r && Boolean(r.prerelease) && !r.draft && typeof r.tag_name === 'string' && r.tag_name.startsWith('lucivo-canary')) || null;
  }
  return data;
}

export function extractReleaseVersion(data: ReleaseRecord | ReleaseRecord[] | null | undefined, canary: boolean = isCanaryBuild()): string | null {
  const target = pickTargetRelease(data, canary);
  if (!target) return null;
  if (canary) {
    return parseCanaryReleaseVersion(String(target.name || '')) || parseCanaryReleaseVersion(String(target.tag_name || ''));
  }
  return parseReleaseVersion(String(target.tag_name || ''));
}

function parseSemver(ver: string): { nums: [number, number, number]; pre: string } {
  const cleaned = (ver || '').trim().replace(/\s*\([^)]*\)\s*$/, '').split('+')[0];
  const dashIdx = cleaned.indexOf('-');
  const core = dashIdx >= 0 ? cleaned.slice(0, dashIdx) : cleaned;
  const pre = dashIdx >= 0 ? cleaned.slice(dashIdx + 1) : '';
  const [maj = 0, min = 0, pat = 0] = core.split('.').map(n => parseInt(n, 10) || 0);
  return { nums: [maj, min, pat], pre };
}

// a が b より新しければ正、同じなら 0、古ければ負（プレリリース版より正式版を新しいとみなす）
export function compareVersions(a: string, b: string): number {
  const pa = parseSemver(a);
  const pb = parseSemver(b);
  for (let i = 0; i < 3; i++) {
    const d = pa.nums[i] - pb.nums[i];
    if (d !== 0) return d;
  }
  if (!pa.pre && pb.pre) return 1;
  if (pa.pre && !pb.pre) return -1;
  return pa.pre.localeCompare(pb.pre);
}

function resultHtml(result: CheckResult): string {
  switch (result.kind) {
    case 'checking':
      return escapeHtml(t('update.statusChecking'));
    case 'latest':
      return escapeHtml(t('update.statusLatest', { version: result.version }));
    case 'newer':
      return `${escapeHtml(t('update.statusNewerPrefix'))}<strong>${escapeHtml(result.version)}</strong>${escapeHtml(t('update.statusNewerSuffix'))}<a href="${escapeHtml(result.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(t('update.openReleaseLink'))}</a>`;
    default:
      return `${escapeHtml(t('update.statusErrorPrefix'))}<a href="${RELEASES_URL}" target="_blank" rel="noopener noreferrer">${escapeHtml(t('update.releasesListLink'))}</a>${escapeHtml(t('update.statusErrorSuffix'))}`;
  }
}

// 実行環境が Web 版（http: / https:）かスタンドアロン版（file:）かを判定する（#89）
export function isWebVersion(): boolean {
  return typeof window !== 'undefined' && window.location.protocol !== 'file:';
}

// 描画済みの案内に、版と確認の結果を書き込む
export function applyUpdateCheckState(root: ParentNode = document): void {
  const web = isWebVersion();
  const headerWrap = document.getElementById('header-update-wrap');
  if (headerWrap) {
    headerWrap.classList.toggle('hidden', web);
    headerWrap.style.display = web ? 'none' : '';
  }
  const moreUpdateItem = document.getElementById('menu-more-update');
  if (moreUpdateItem) {
    moreUpdateItem.classList.toggle('hidden', web);
    moreUpdateItem.style.display = web ? 'none' : '';
  }

  root.querySelectorAll<HTMLElement>('.update-check-version').forEach(el => { el.textContent = APP_VERSION; });
  root.querySelectorAll<HTMLElement>('.btn-check-update, .update-check-result').forEach(el => {
    el.classList.toggle('hidden', web);
    el.style.display = web ? 'none' : '';
  });
  root.querySelectorAll<HTMLElement>('.empty-guide-latest').forEach(el => {
    const label = el.querySelector<HTMLElement>('.empty-guide-latest-label');
    const link = el.querySelector<HTMLAnchorElement>('.empty-guide-latest-link');
    if (web) {
      if (label) label.textContent = t('update.standaloneHere');
      if (link) {
        link.href = RELEASES_URL;
        link.textContent = 'github.com/prankster-freedom/Lucivo/releases';
      }
    }
  });
  if (web) return;

  root.querySelectorAll<HTMLElement>('.update-check-result').forEach(el => {
    el.innerHTML = lastResult ? resultHtml(lastResult) : '';
    el.dataset.state = lastResult ? lastResult.kind : '';
  });
  root.querySelectorAll<HTMLButtonElement>('.btn-check-update, #menu-check-update').forEach(btn => {
    btn.disabled = !!lastResult && lastResult.kind === 'checking';
  });
  const headerBtn = document.getElementById('btn-header-update') as HTMLButtonElement | null;
  const headerLabel = document.getElementById('header-update-label');
  const headerMenuResult = document.getElementById('header-update-menu-result');
  if (headerMenuResult) {
    headerMenuResult.classList.toggle('hidden', !lastResult);
  }
  if (headerLabel) {
    if (lastResult?.kind === 'checking') {
      headerLabel.textContent = t('update.headerChecking');
    } else if (lastResult?.kind === 'newer') {
      headerLabel.textContent = t('update.headerNewer');
    } else if (lastResult?.kind === 'latest') {
      headerLabel.textContent = t('update.headerLatest');
    } else {
      headerLabel.textContent = t('update.headerLabel');
    }
  }
  if (headerBtn) {
    headerBtn.classList.toggle('is-active', lastResult?.kind === 'newer');
    if (lastResult?.kind === 'latest') {
      headerBtn.title = t('update.headerTitleLatest', { version: lastResult.version });
    } else if (lastResult?.kind === 'newer') {
      headerBtn.title = t('update.headerTitleNewer', { version: lastResult.version, current: APP_VERSION });
    } else {
      headerBtn.title = t('update.headerTitleDefault', { version: APP_VERSION });
    }
  }
}

async function fetchLatest(): Promise<CheckResult> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  const canary = isCanaryBuild(APP_VERSION);
  try {
    const res = await fetch(resolveReleaseApiUrl(APP_VERSION), {
      headers: { Accept: 'application/vnd.github+json' },
      cache: 'no-store',
      signal: controller.signal
    });
    if (!res.ok) return { kind: 'error' };
    const data = await res.json();
    const target = pickTargetRelease(data, canary);
    const version = extractReleaseVersion(target, canary);
    if (!target || !version) return { kind: 'error' };
    if (compareVersions(version, APP_VERSION) > 0) {
      const url = typeof target.html_url === 'string' && target.html_url.startsWith('https://github.com/') ? target.html_url : RELEASES_URL;
      return { kind: 'newer', version, url };
    }
    return { kind: 'latest', version: APP_VERSION };
  } catch (_) {
    return { kind: 'error' };
  } finally {
    clearTimeout(timer);
  }
}

export async function checkForUpdate(): Promise<void> {
  if (isWebVersion()) return;
  if (lastResult && lastResult.kind === 'checking') return;
  lastResult = { kind: 'checking' };
  applyUpdateCheckState();
  showToast(t('update.toastChecking'));
  lastResult = await fetchLatest();
  applyUpdateCheckState();
  if (lastResult.kind === 'latest') {
    showToast(t('update.toastLatest', { version: lastResult.version }));
  } else if (lastResult.kind === 'newer') {
    showToast(t('update.toastNewer', { version: lastResult.version }));
  } else if (lastResult.kind === 'error') {
    showToast(t('update.toastError'));
  }
}

// 案内は描画のたびに作り直すため、ボタンの押下は document で受ける
export function setupUpdateCheck(): void {
  document.addEventListener('click', e => {
    const target = e.target as Element | null;
    if (target && target.closest('.btn-check-update, #menu-check-update')) {
      e.preventDefault();
      checkForUpdate();
    }
  });
}
