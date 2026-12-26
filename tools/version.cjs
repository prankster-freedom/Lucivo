'use strict';
// 版番号を標準出力に出す（release スキルのひな形 version.cjs を写したもの。規則は同スキルの versioning.md、
// doc/2.ARCHITECTURE.md 6.1 ARC-DELIVERY-003）。release.yml・canary-release.yml・deploy.yml から呼ぶ。
//
// 使い方: node tools/version.cjs [--canary] [--vscode] [--at <ISO 8601 の日時>] [package.json のパス | -]
//   - 既定: 正式版の版 X.Y.Z（package.json の version）をそのまま出す
//   - --canary: Canary の版 X.Y.P を出す。X.Y は渡した版（直前の正式版。main の版定義）の X.Y、
//     P はビルド日時（日本時間 JST）の 9 桁の固定桁 YYMMDDttt（ttt はその日の経過時間を 1/1000 日単位にした値）
//   - --vscode: VS Code 拡張用の版 X.Y.(Z * 10^8) を出す（単一拡張 ID + --pre-release 運用。Z <= 20）
//   - --vscode --canary: VS Code 拡張プレリリース用の版 X.Y.(Z * 10^8 + YYDDDttt) を出す（DDD は年内通算日 001〜366）
//   - --at: Canary の日時を指定する（試験用。省略時は現在時刻）
//   - "-" を渡すと標準入力から読む（例: git show origin/main:package.json | node tools/version.cjs --canary -）
const fs = require('node:fs');

const JST_OFFSET_MS = 9 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_VERSION_INT = 2147483647;
const VSCODE_PATCH_MULTIPLIER = 100_000_000;
const MAX_VSCODE_PATCH = 20;

function parseVersion(v) {
  const m = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.exec(String(v).trim());
  if (!m) throw new Error(`版の形式が X.Y.Z ではありません: ${v}`);
  const nums = [Number(m[1]), Number(m[2]), Number(m[3])];
  if (nums.some(n => n > MAX_VERSION_INT)) {
    throw new Error(`版の各数値が上限（${MAX_VERSION_INT}）を超えています: ${v}`);
  }
  return nums;
}

/** Canary の PATCH（YYMMDDttt）。日本時間には夏時間がないため、時刻とともに単調に増える */
function canaryPatch(date) {
  const jst = new Date(date.getTime() + JST_OFFSET_MS);
  const yy = String(jst.getUTCFullYear() % 100).padStart(2, '0');
  const mm = String(jst.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(jst.getUTCDate()).padStart(2, '0');
  const msOfDay = jst.getTime() - Date.UTC(jst.getUTCFullYear(), jst.getUTCMonth(), jst.getUTCDate());
  const ttt = String(Math.floor((msOfDay * 1000) / DAY_MS)).padStart(3, '0');
  return `${yy}${mm}${dd}${ttt}`;
}

/** VS Code 拡張プレリリース用の日時下位 8 桁（YYDDDttt。JST 基準、DDD は年内通算日 001〜366） */
function vscodeCanaryDateCode(date) {
  const jst = new Date(date.getTime() + JST_OFFSET_MS);
  const year = jst.getUTCFullYear();
  if (year < 2026 || year > 2099) {
    throw new Error(`VS Code 拡張プレリリース版の対応年（2026〜2099）を超えています: ${year}`);
  }
  const yy = String(year % 100).padStart(2, '0');
  const startOfYear = Date.UTC(year, 0, 1);
  const startOfDay = Date.UTC(year, jst.getUTCMonth(), jst.getUTCDate());
  const ddd = String(Math.floor((startOfDay - startOfYear) / DAY_MS) + 1).padStart(3, '0');
  const msOfDay = jst.getTime() - startOfDay;
  const ttt = String(Math.floor((msOfDay * 1000) / DAY_MS)).padStart(3, '0');
  return `${yy}${ddd}${ttt}`;
}

function assertVscodePatchRange(patch, baseVersion) {
  if (patch > MAX_VSCODE_PATCH) {
    throw new Error(`VS Code 拡張の PATCH 圧縮上限（Z <= ${MAX_VSCODE_PATCH}）を超えています: ${baseVersion}`);
  }
}

/** Canary の版 X.Y.P。X.Y は直前の正式版のもの */
function canaryVersion(baseVersion, date = new Date()) {
  const [maj, min] = parseVersion(baseVersion);
  return `${maj}.${min}.${Number(canaryPatch(date))}`;
}

/** VS Code 拡張の正式版 X.Y.(Z * 10^8)。Z = 0 は X.Y.0 */
function vscodeVersion(baseVersion) {
  const [maj, min, patch] = parseVersion(baseVersion);
  assertVscodePatchRange(patch, baseVersion);
  return `${maj}.${min}.${patch * VSCODE_PATCH_MULTIPLIER}`;
}

/** VS Code 拡張のプレリリース版 X.Y.(Z * 10^8 + YYDDDttt) */
function vscodeCanaryVersion(baseVersion, date = new Date()) {
  const [maj, min, patch] = parseVersion(baseVersion);
  assertVscodePatchRange(patch, baseVersion);
  const code = Number(vscodeCanaryDateCode(date));
  return `${maj}.${min}.${patch * VSCODE_PATCH_MULTIPLIER + code}`;
}

function readBaseVersion(target) {
  const raw = target === '-' ? fs.readFileSync(0, 'utf8') : fs.readFileSync(target, 'utf8');
  const pkg = JSON.parse(raw);
  if (typeof pkg.version !== 'string') throw new Error(`${target} に version がありません。`);
  parseVersion(pkg.version);
  return pkg.version;
}

function main(argv) {
  let canary = false;
  let vscode = false;
  let at = new Date();
  let target = 'package.json';
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--canary') canary = true;
    else if (argv[i] === '--vscode') vscode = true;
    else if (argv[i] === '--at') at = new Date(argv[++i]);
    else if (argv[i].startsWith('-') && argv[i] !== '-') throw new Error(`不明なオプションです: ${argv[i]}`);
    else target = argv[i];
  }
  if (Number.isNaN(at.getTime())) throw new Error('--at の日時を読めません。');
  const base = readBaseVersion(target);
  if (vscode) return canary ? vscodeCanaryVersion(base, at) : vscodeVersion(base);
  return canary ? canaryVersion(base, at) : base;
}

if (require.main === module) {
  try {
    process.stdout.write(`${main(process.argv.slice(2))}\n`);
  } catch (err) {
    console.error(err.message);
    process.exit(1);
  }
}

module.exports = {
  VSCODE_PATCH_MULTIPLIER,
  MAX_VSCODE_PATCH,
  parseVersion,
  canaryPatch,
  vscodeCanaryDateCode,
  canaryVersion,
  vscodeVersion,
  vscodeCanaryVersion
};
