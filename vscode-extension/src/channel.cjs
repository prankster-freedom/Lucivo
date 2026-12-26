// VS Code 拡張のチャネル判定（FR-WORKSPACE-015、doc/2.ARCHITECTURE.md 6.1 ARC-DELIVERY-016）。
// 単一拡張 ID（miyabitones.lucivo）+ --pre-release 運用では、manifest の version の PATCH 下 8 桁
// （Z * 10^8 + YYDDDttt の YYDDDttt 部分、26001000〜99366999）でプレリリース版を判別する。vscode に依存しない
const CANARY_SUFFIX = '-canary';
const VSCODE_PATCH_MULTIPLIER = 100_000_000;
const MIN_PRERELEASE_DATE_CODE = 26_001_000;
const MAX_PRERELEASE_DATE_CODE = 99_366_999;

/** 旧別拡張 ID（末尾が -canary）か（後方互換用） */
function isCanaryId(id) {
  return typeof id === 'string' && id.endsWith(CANARY_SUFFIX);
}

/** VS Code 拡張の version（X.Y.(Z * 10^8 + YYDDDttt)）がプレリリース版か */
function isVscodePreReleaseVersion(version) {
  if (typeof version !== 'string') return false;
  const m = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.exec(version.trim());
  if (!m) return false;
  const patch = Number(m[3]);
  const rem = patch % VSCODE_PATCH_MULTIPLIER;
  return rem >= MIN_PRERELEASE_DATE_CODE && rem <= MAX_PRERELEASE_DATE_CODE;
}

module.exports = {
  CANARY_SUFFIX,
  VSCODE_PATCH_MULTIPLIER,
  isCanaryId,
  isVscodePreReleaseVersion
};
