// 正式版と Canary の拡張 ID の関係（FR-WORKSPACE-015、doc/2.ARCHITECTURE.md 6.1 ARC-DELIVERY-016）。
// Canary は別の拡張（ID の末尾が -canary）として出し、正式版と同時に有効にしない前提とする。
// 同時に有効にするとコマンド ID が重なるため、Canary の起動時に正式版が有効なら警告する。vscode に依存しない
const CANARY_SUFFIX = '-canary';

/** 拡張 ID（publisher.name）が Canary のものか */
function isCanaryId(id) {
  return typeof id === 'string' && id.endsWith(CANARY_SUFFIX);
}

/** Canary の拡張 ID から、同時に有効にしてはいけない正式版の拡張 ID を返す。正式版なら null */
function conflictingExtensionId(id) {
  return isCanaryId(id) ? id.slice(0, -CANARY_SUFFIX.length) : null;
}

module.exports = { CANARY_SUFFIX, isCanaryId, conflictingExtensionId };
