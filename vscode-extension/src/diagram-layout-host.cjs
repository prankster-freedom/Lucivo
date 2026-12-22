// VS Code 拡張ホスト側での Mermaid レイアウト安全書き戻しヘルパー（FR-MERMAID-011, DD-MERMAID-106）
'use strict';

/**
 * Markdown 文字列中から originalCode に一致する Mermaid コードフェンスの本文範囲を特定し、
 * nextCode への置換オフセットと置換テキストを返す。見つからない場合は null を返す。
 */
function findMermaidBlockReplacement(markdown, originalCode, nextCode) {
  const targetNormalized = String(originalCode || '').replace(/\r\n?/g, '\n').trim();
  if (!targetNormalized) return null;
  const fenceRe = /(^[ \t]{0,3})(`{3,}|~{3,})([ \t]*(?:mermaid|plantuml|puml)(?:[ \t][^\r\n]*)?)\r?\n([\s\S]*?)^[ \t]{0,3}\2[ \t]*\r?$/gim;
  let m;
  while ((m = fenceRe.exec(markdown)) !== null) {
    const body = m[4];
    if (body.replace(/\r\n?/g, '\n').trim() !== targetNormalized) continue;
    const headerLen = m[1].length + m[2].length + m[3].length;
    const afterHeader = markdown.slice(m.index + headerLen);
    const eol = afterHeader.startsWith('\r\n') ? '\r\n' : '\n';
    const startOffset = m.index + headerLen + eol.length;
    const endOffset = startOffset + body.length;
    const replacementText = String(nextCode || '').replace(/\r?\n/g, eol).trimEnd() + eol;
    return { startOffset, endOffset, replacementText };
  }
  return null;
}

/**
 * Webview からの `applyDiagramLayout` メッセージを受けて、VS Code WorkspaceEdit で
 * 該当 Mermaid ブロック本文のみを安全置換し、`applyDiagramLayoutResult` を返信する。
 */
async function handleApplyDiagramLayoutMessage(webview, document, message, vscodeApi) {
  const requestId = Number(message && message.requestId);
  const respond = (ok, reason) => {
    webview.postMessage({
      type: 'applyDiagramLayoutResult',
      requestId,
      ok: Boolean(ok),
      ...(reason ? { reason } : {})
    });
  };
  if (!document || typeof document.getText !== 'function') {
    respond(false, 'no-document');
    return false;
  }
  const found = findMermaidBlockReplacement(document.getText(), message.originalCode, message.nextCode);
  if (!found) {
    respond(false, 'block-not-found');
    return false;
  }
  try {
    const startPos = document.positionAt(found.startOffset);
    const endPos = document.positionAt(found.endOffset);
    const range = new vscodeApi.Range(startPos, endPos);
    const edit = new vscodeApi.WorkspaceEdit();
    edit.replace(document.uri, range, found.replacementText);
    const applied = await vscodeApi.workspace.applyEdit(edit);
    respond(Boolean(applied), applied ? undefined : 'edit-rejected');
    return Boolean(applied);
  } catch (err) {
    respond(false, err && err.message ? err.message : 'edit-error');
    return false;
  }
}

module.exports = {
  findMermaidBlockReplacement,
  handleApplyDiagramLayoutMessage
};
