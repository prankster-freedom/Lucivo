/**
 * tests/editor-features.test.cjs
 *
 * エディタ軽量 Markdown 強調表示・ウィンドウ分割・色ピッカー編集ロジックの単体テスト
 * （FR-WORKSPACE-012, FR-WORKSPACE-013, ARC-WORKSPACE-012, ARC-WORKSPACE-013,
 *   DD-WORKSPACE-100, DD-WORKSPACE-101, DD-WORKSPACE-102, DD-WORKSPACE-103, TC-WORKSPACE-044）。
 * 実行: node tests/editor-features.test.cjs
 */
'use strict';

const assert = require('assert');
const path = require('path');
const esbuild = require('esbuild');

const ROOT = path.resolve(__dirname, '..');

function loadTsModule(relPath) {
  const result = esbuild.buildSync({
    entryPoints: [path.join(ROOT, relPath)],
    bundle: true,
    write: false,
    format: 'cjs',
    platform: 'node'
  });
  const mod = { exports: {} };
  const fn = new Function('require', 'module', 'exports', result.outputFiles[0].text);
  fn(require, mod, mod.exports);
  return mod.exports;
}

function stripTagsAndUnescape(html) {
  let text = '';
  let inTag = false;
  for (let i = 0; i < html.length; i++) {
    const ch = html[i];
    if (ch === '<') {
      inTag = true;
      continue;
    }
    if (ch === '>' && inTag) {
      inTag = false;
      continue;
    }
    if (!inTag) text += ch;
  }
  return text
    .replace(/&quot;/g, '"')
    .replace(/&gt;/g, '>')
    .replace(/&lt;/g, '<')
    .replace(/&amp;/g, '&');
}

function run() {
  const hl = loadTsModule('src/ts/ui/editor-highlight.ts');
  const cp = loadTsModule('src/ts/ui/editor-color-picker.ts');

  // 1. 基本構文ハイライトと文字完全一致
  const sampleLines = [
    '# 見出し 1',
    '通常文 **太字** *斜体* ~~取消~~ `code` #2563EB',
    '[リンク](https://example.com) ![画像](img.png)',
    '> 引用行 #0F0',
    '- [x] タスク項目',
    '1. 番号付きリスト',
    '---',
    '```ts',
    'const #notHeading = "#112233";',
    '```'
  ];
  const res = hl.highlightMarkdownLines(sampleLines);
  assert.ok(res.html.includes('class="ed-hl-heading"'), '見出しがハイライトされる');
  assert.ok(res.html.includes('class="ed-hl-strong"'), '太字がハイライトされる');
  assert.ok(res.html.includes('class="ed-hl-em"'), '斜体がハイライトされる');
  assert.ok(res.html.includes('class="ed-hl-del"'), '取消線がハイライトされる');
  assert.ok(res.html.includes('class="ed-hl-code"'), 'インラインコードがハイライトされる');
  assert.ok(res.html.includes('class="ed-hl-color"'), 'カラーコードがハイライトされる');
  assert.ok(res.html.includes('class="ed-hl-link"'), 'リンクがハイライトされる');
  assert.ok(res.html.includes('class="ed-hl-quote"'), '引用がハイライトされる');
  assert.ok(res.html.includes('class="ed-hl-list"'), 'リストがハイライトされる');
  assert.ok(res.html.includes('class="ed-hl-hr"'), '水平線がハイライトされる');
  assert.ok(res.html.includes('class="ed-hl-fence"'), 'コードブロックフェンスがハイライトされる');
  assert.ok(res.html.includes('class="ed-hl-code-line"'), 'コードブロック内部行がハイライトされる');
  assert.strictEqual(res.endInFence, false, '閉じたコードブロック後はフェンス外');

  const reconstructed = stripTagsAndUnescape(res.html);
  assert.strictEqual(reconstructed, sampleLines.join('\n'), 'ハイライト後のテキストが元文字列と完全一致する');

  // 2. 44万字級大容量文書のウィンドウ分割と高速性
  const chunkLine = '## セクション\n通常テキスト **強調** `inline` [link](https://example.com) #2563EB\n';
  const bigLines = [];
  while (bigLines.length < 20000) {
    bigLines.push('## セクション ' + bigLines.length);
    bigLines.push(chunkLine.trim());
    bigLines.push('```js');
    bigLines.push('const x = 1;');
    bigLines.push('```');
  }
  const bigText = bigLines.join('\n');
  assert.ok(bigText.length > 400000, '40万字以上のテストデータ');

  const t0 = Date.now();
  const win = hl.computeHighlightWindow(bigText, 50000, 100000, 600);
  const winHtml = hl.highlightMarkdownLines(win.visibleLines, win.startInFence, win.startFenceChar);
  const elapsed = Date.now() - t0;

  assert.ok(win.visibleLines.length <= 250, `可視ウィンドウは最大250行 (actual: ${win.visibleLines.length})`);
  assert.strictEqual(
    win.beforeText + win.visibleLines.join('\n') + win.afterText,
    bigText,
    'ウィンドウ分割後の結合テキストが元文書と完全一致する'
  );
  assert.ok(elapsed < 100, `大容量文書のウィンドウハイライトが高速に完了する (${elapsed}ms)`);
  assert.ok(winHtml.html.length > 0, '可視ウィンドウ HTML が生成される');

  // 3. 色ピッカー編集ロジック
  const textWithColor = '背景色は #2563eb で、文字は赤です。';
  const cursorInHex = textWithColor.indexOf('#2563eb') + 3;
  const found = cp.findHexColorAtCursor(textWithColor, cursorInHex, cursorInHex);
  assert.ok(found, 'カーソル位置の既存カラーコードを検出できる');
  assert.strictEqual(found.raw, '#2563eb');
  assert.strictEqual(found.normalized, '#2563EB');

  const editReplace = cp.computeColorEdit(textWithColor, cursorInHex, cursorInHex, '#059669', 'hex');
  const replaced =
    textWithColor.slice(0, editReplace.replaceStart) +
    editReplace.replacement +
    textWithColor.slice(editReplace.replaceEnd);
  assert.strictEqual(replaced, '背景色は #059669 で、文字は赤です。', '既存カラーコードが置換される');

  // 選択テキストへの span 装飾
  const plainText = '重要な注意を確認する';
  const editSpan = cp.computeColorEdit(plainText, 0, 5, '#DC2626', 'span');
  const spanned =
    plainText.slice(0, editSpan.replaceStart) +
    editSpan.replacement +
    plainText.slice(editSpan.replaceEnd);
  assert.strictEqual(spanned, '<span style="color: #DC2626">重要な注意</span>を確認する', '選択テキストが span で装飾される');

  // 選択なし時の新規挿入
  const editInsert = cp.computeColorEdit('色: ', 3, 3, '#7C3AED', 'hex');
  const inserted = '色: '.slice(0, editInsert.replaceStart) + editInsert.replacement;
  assert.strictEqual(inserted, '色: #7C3AED', 'カーソル位置へカラーコードが挿入される');

  console.log(`editor-features.test.cjs: ALL PASS (bigText=${bigText.length}ch, window=${elapsed}ms)`);
}

run();
