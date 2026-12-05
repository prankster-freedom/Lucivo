// Web 版の利用状況計測（FR-WORKSPACE-010, ARC-WORKSPACE-007〜010）
// 正式版・プレビュー版でのデザインスタイル・トーン・発表モードおよび主要 UI 操作の回数のみを dataLayer へ送信する。
// ローカル開発ビルド、スタンドアロン版（file://）、E2E 自動テスト（webdriver）では送信しない。
import { APP_VERSION } from './update-check';

export const ANALYTICS_OPT_OUT_KEY = 'lucivo-analytics-opt-out';
export const GA_MEASUREMENT_ID = 'G-WJ131YM4CX';
export const ANALYTICS_ALLOWED_HOST = 'prankster-freedom.github.io';

export type ReleaseChannel = 'production' | 'preview';

export type FeatureName =
  | 'visual_layout'
  | 'page_scale'
  | 'stage_mode'
  | 'view_mode'
  | 'editor_lock'
  | 'print'
  | 'language'
  | 'appearance'
  | 'front_matter'
  | 'animation'
  | 'ambient_effects';

let featureTrackingSuppressDepth = 0;

/**
 * 発表モードやステージ発表の内部自動切替中に、機能選択イベントが誤送信されないよう一時抑止する。
 */
export function runWithoutFeatureTracking<T>(fn: () => T): T {
  featureTrackingSuppressDepth += 1;
  try {
    return fn();
  } finally {
    featureTrackingSuppressDepth = Math.max(0, featureTrackingSuppressDepth - 1);
  }
}

export interface AnalyticsEnv {
  version: string;
  protocol: string;
  hostname?: string;
  webdriver: boolean;
  optedOut?: boolean;
}

declare global {
  interface Window {
    dataLayer?: Array<Record<string, unknown>>;
    [key: `ga-disable-${string}`]: boolean | undefined;
  }
}

export function isAnalyticsOptedOut(
  storage: Pick<Storage, 'getItem'> | null | undefined = typeof window !== 'undefined' ? window.localStorage : undefined
): boolean {
  if (!storage) return false;
  try {
    return storage.getItem(ANALYTICS_OPT_OUT_KEY) === '1';
  } catch {
    return false;
  }
}

export function setAnalyticsOptedOut(
  optedOut: boolean,
  storage: Pick<Storage, 'setItem' | 'removeItem'> | null | undefined = typeof window !== 'undefined' ? window.localStorage : undefined,
  win: Record<string, unknown> | undefined = typeof window !== 'undefined' ? (window as unknown as Record<string, unknown>) : undefined
): void {
  if (storage) {
    try {
      if (optedOut) storage.setItem(ANALYTICS_OPT_OUT_KEY, '1');
      else storage.removeItem(ANALYTICS_OPT_OUT_KEY);
    } catch {
      // ignore storage errors
    }
  }
  if (win) {
    win[`ga-disable-${GA_MEASUREMENT_ID}`] = Boolean(optedOut);
  }
}

/**
 * 埋め込み済みバージョン文字列から配布種別（production / preview）を判定する。
 * ローカル開発ビルド（`X.Y.Z` のみで `(build id:` を含まない）は null を返す。
 */
export function getReleaseChannel(version: string): ReleaseChannel | null {
  if (typeof version !== 'string' || !version.includes('(build id:')) {
    return null;
  }
  return version.includes('-canary') ? 'preview' : 'production';
}

function getDefaultAnalyticsEnv(): AnalyticsEnv {
  return {
    version: APP_VERSION,
    protocol: typeof window !== 'undefined' && window.location ? window.location.protocol : '',
    hostname: typeof window !== 'undefined' && window.location ? window.location.hostname : '',
    webdriver: typeof navigator !== 'undefined' ? Boolean(navigator.webdriver) : false,
    optedOut: isAnalyticsOptedOut()
  };
}

export function resolveReleaseChannel(env: AnalyticsEnv = getDefaultAnalyticsEnv()): ReleaseChannel | null {
  if (env.protocol !== 'https:' || env.webdriver || env.optedOut) {
    return null;
  }
  if (env.hostname !== undefined && env.hostname !== ANALYTICS_ALLOWED_HOST) {
    return null;
  }
  return getReleaseChannel(env.version);
}

/**
 * 選択された ID と配布種別のみを dataLayer へ送信する。
 * 文書内容・ファイル名・URL パス等は一切送信しない。
 */
export function trackWebEvent(
  eventName: string,
  params: Record<string, string>,
  env?: AnalyticsEnv
): boolean {
  const channel = resolveReleaseChannel(env);
  if (!channel || typeof window === 'undefined') {
    return false;
  }
  window.dataLayer = window.dataLayer || [];
  window.dataLayer.push({
    event: eventName,
    release_channel: channel,
    ...params
  });
  return true;
}

/**
 * その他の主要機能の選択を共通イベント `feature_select`（`feature_name` / `feature_value`）として送信する。
 * 固定の識別子のみを扱い、ファイル名・文書内容・URL 等は一切送信しない。
 */
export function trackFeatureSelect(
  feature: FeatureName,
  value: string,
  env?: AnalyticsEnv
): boolean {
  if (featureTrackingSuppressDepth > 0) {
    return false;
  }
  return trackWebEvent('feature_select', { feature_name: feature, feature_value: value }, env);
}
