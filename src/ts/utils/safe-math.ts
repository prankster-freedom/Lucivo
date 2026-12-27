/**
 * 0 除算（Infinity / NaN 流出）および falsy 数値変換（'0' || 1 の素通り）を防ぐ
 * 安全な数値変換・除算ユーティリティと Brand 型定義（#696）。
 */

export type PositiveNumber = number & { readonly __brand: 'PositiveNumber' };
export type NonZeroNumber = number & { readonly __brand: 'NonZeroNumber' };

/** 有限かつ正（> 0）の数値かを判定する型ガード */
export function isPositiveNumber(value: unknown): value is PositiveNumber {
  return typeof value === 'number' && Number.isFinite(value) && value > 0;
}

/** 有限かつ非ゼロ（!== 0）の数値かを判定する型ガード */
export function isNonZeroNumber(value: unknown): value is NonZeroNumber {
  return typeof value === 'number' && Number.isFinite(value) && value !== 0;
}

/**
 * 任意の値を有限数値へ安全に変換する。
 * - 空文字・空白のみの文字列は `fallback` を返す（`Number('') === 0` の罠を回避）。
 * - `'0'` は `0` として正しく返す（`Number(val || 1)` の falsy 素通りを回避）。
 * - `null` / `undefined` / `boolean` / `object` は暗黙数値化せず `fallback` を返す。
 */
export function toFiniteNumber(value: unknown, fallback: number): number {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : fallback;
  }
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (trimmed === '') return fallback;
    const parsed = Number(trimmed);
    return Number.isFinite(parsed) ? parsed : fallback;
  }
  return fallback;
}

/**
 * 任意の値を正の有限数値（PositiveNumber）へ安全に正規化する。
 * 正の有限値にならない場合は `fallback`（それ自体も正の有限値でない場合は `1`）を返す。
 */
export function toPositiveNumber(value: unknown, fallback = 1): PositiveNumber {
  const safeFallback = isPositiveNumber(fallback) ? fallback : (1 as PositiveNumber);
  const parsed = toFiniteNumber(value, Number.NaN);
  return isPositiveNumber(parsed) ? parsed : safeFallback;
}

/**
 * 正の有限数値であれば PositiveNumber として返し、それ以外は null を返す。
 * フォールバック値ではなく早期リターンで防御したい境界チェック向け。
 */
export function asPositiveNumber(value: number): PositiveNumber | null {
  return isPositiveNumber(value) ? value : null;
}

/**
 * 非ゼロの有限分母を保証した安全な除算。
 * 分母が 0・非有限、または計算結果が非有限（オーバーフロー等）の場合は `fallback` を返す。
 */
export function safeDiv(numerator: number, denominator: number, fallback = 0): number {
  if (!Number.isFinite(numerator) || !Number.isFinite(denominator) || denominator === 0) {
    return fallback;
  }
  // safe-div: denominator が非ゼロ有限値であることを直前で検証済み
  const result = numerator / denominator;
  return Number.isFinite(result) ? result : fallback;
}

/**
 * 正の有限分母（> 0）を保証した安全な除算（寸法・倍率・比率計算向け）。
 * 分母が 0 以下・非有限、または計算結果が非有限の場合は `fallback` を返す。
 */
export function safePositiveDiv(numerator: number, denominator: number, fallback = 0): number {
  if (!Number.isFinite(numerator) || !Number.isFinite(denominator) || denominator <= 0) {
    return fallback;
  }
  // safe-div: denominator が正の有限値であることを直前で検証済み
  const result = numerator / denominator;
  return Number.isFinite(result) ? result : fallback;
}

/**
 * 非ゼロの有限分母を保証した安全な剰余演算。
 * 分母が 0・非有限、または計算結果が非有限の場合は `fallback` を返す。
 */
export function safeMod(numerator: number, denominator: number, fallback = 0): number {
  if (!Number.isFinite(numerator) || !Number.isFinite(denominator) || denominator === 0) {
    return fallback;
  }
  // safe-div: denominator が非ゼロ有限値であることを直前で検証済み
  const result = numerator % denominator;
  return Number.isFinite(result) ? result : fallback;
}
