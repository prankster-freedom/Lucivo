/**
 * tests/markdown-extensions.test.cjs
 *
 * L0/L1/L2 単体・結合テスト:
 * - src/ts/markdown/front-matter.ts（YAML 抽出・色分け・XSS エスケープ: TC-MARKDOWN-050, 051, 053, 054）
 * - src/ts/markdown/tree.ts（フォルダツリー認識・アイコン種別・非ツリー除外: TC-MARKDOWN-024〜026）
 * - src/ts/markdown/footnotes.ts（GFM 脚注採番・章末/文書末配置: TC-MARKDOWN-027）
 * - src/ts/markdown/syntax-highlight.ts（TS/JSON/HTML 構文トークン色分け・XSS 安全: TC-VISUAL-045）
 * - src/ts/markdown/local-images.ts（ローカル/UNC/相対/JXL 判定: TC-MARKDOWN-030〜032）
 * - L0 同梱サンプルに独自 HTML class が混入していない静的検査（TC-MARKDOWN-018, 020）
 */
'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { marked } = require('marked');
const { loadTsModule, ROOT } = require('./helpers/load-ts.cjs');

const fm = loadTsModule('src/ts/markdown/front-matter.ts');
const tree = loadTsModule('src/ts/markdown/tree.ts');
const syntax = loadTsModule('src/ts/markdown/syntax-highlight.ts');
const localImg = loadTsModule('src/ts/markdown/local-images.ts', {
  globals: { window: {}, document: { createElement: () => ({ className: '', textContent: '', appendChild() {} }) } }
});

// ---- 1. front-matter.ts ----
{
  const md = '---\ntitle: "Lucivo"\n# comment\ntags: [a, b]\n---\n\n# Body\n';
  const split = fm.splitFrontMatter(md);
  assert.ok(split.yaml && split.yaml.includes('title: "Lucivo"'));
  assert.strictEqual(split.body.trim(), '# Body');

  // 未閉鎖・途中・空 --- はフロントマターとして誤認しない（空は空文字 yaml）
  assert.strictEqual(fm.splitFrontMatter('---\ntitle: unclosed\n# Body').yaml, null);
  assert.strictEqual(fm.splitFrontMatter('# Heading\n\n---\nkey: val\n---\n').yaml, null);
  assert.strictEqual(fm.splitFrontMatter('---\n---\n# Body').yaml, '');

  // YAML 簡易色分けと XSS エスケープ
  const html = fm.buildFrontMatterHtml('title: <img src=x onerror=alert(1)>\n# note\nflag: true');
  assert.ok(!html.includes('<img '), 'HTML タグが生出力されないこと');
  assert.ok(html.includes('&lt;img'), 'タグがエスケープされること');
  assert.ok(html.includes('fm-key') && html.includes('fm-comment'));
}

// ---- 2. tree.ts ----
{
  const sampleTree = [
    'project/',
    '├── src/          # ソースコード',
    '│   ├── app.ts    # エントリー',
    '│   └── style.css',
    '└── README.md'
  ].join('\n');
  const nodes = tree.parseTreeText(sampleTree, 'tree');
  assert.ok(Array.isArray(nodes) && nodes.length === 5);
  assert.strictEqual(nodes[0].name, 'project');
  assert.strictEqual(nodes[0].depth, 0);
  assert.strictEqual(nodes[0].kind, 'folder');
  assert.strictEqual(nodes[1].name, 'src');
  assert.strictEqual(nodes[1].depth, 1);
  assert.strictEqual(nodes[1].note, 'ソースコード');
  assert.strictEqual(nodes[2].depth, 2);

  const html = tree.buildTreeHtml(nodes);
  assert.ok(html.includes('md-tree') && html.includes('is-folder') && html.includes('md-tree-note'));
  assert.strictEqual(tree.treeNodeKind('app.ts', false), 'code');
  assert.strictEqual(tree.treeNodeKind('logo.png', false), 'image');
  assert.strictEqual(tree.treeNodeKind('src/', true), 'folder');

  // 通常の文章段落はツリーと誤認しない
  assert.strictEqual(tree.parseTreeText('これは通常の段落です。\n2 行目です。', 'paragraph'), null);
}

// ---- 3. footnotes.ts（marked 結合 L2）----
{
  const fnMod = loadTsModule('src/ts/markdown/footnotes.ts', {
    globals: { marked, window: {} }
  });
  fnMod.resetFootnotes();
  fnMod.setupMarkedFootnotes();
  const src = [
    '# Doc',
    '',
    '## Section 1',
    '',
    '本文[^a]と未定義[^missing]とコード `[^a]`。',
    '',
    '[^a]: 脚注Aの本文'
  ].join('\n');
  const tokens = marked.lexer(src);
  const processedFast = fnMod.applyFootnotes(tokens, false);
  const htmlFast = marked.parser(processedFast);
  assert.ok(htmlFast.includes('footnote') || htmlFast.includes('fn-'), '高速モードで脚注要素が生成されること');
  assert.ok(htmlFast.includes('脚注Aの本文'), '定義済み脚注本文が出力されること');
  assert.ok(htmlFast.includes('[^missing]'), '未定義脚注は原文のまま残ること');
}

// ---- 4. syntax-highlight.ts ----
{
  const tsHtml = syntax.highlightCodeSyntax('export const n: number = 42; // comment\nfunction foo() { return "hi"; }', 'ts');
  assert.ok(tsHtml.includes('hl-kw') && tsHtml.includes('hl-num') && tsHtml.includes('hl-cmt') && tsHtml.includes('hl-str'));
  const jsonHtml = syntax.highlightCodeSyntax('{"name": "lucivo", "count": 3, "ok": true}', 'json');
  assert.ok(jsonHtml.includes('hl-attr') && jsonHtml.includes('hl-str') && jsonHtml.includes('hl-num'));
  const xssHtml = syntax.highlightCodeSyntax('const s = "<script>alert(1)</script>";', 'js');
  assert.ok(!xssHtml.includes('<script>'), 'ハイライト結果に生の script タグが出ないこと');
}

// ---- 5. local-images.ts ----
{
  assert.strictEqual(localImg.toLocalImageUrl('C:\\Users\\demo\\a b.png'), 'file:///C:/Users/demo/a b.png');
  assert.strictEqual(localImg.toLocalImageUrl('\\\\server\\share\\img.png'), 'file://server/share/img.png');
  assert.strictEqual(localImg.toLocalImageUrl('file:///tmp/a.png'), 'file:///tmp/a.png');
  assert.strictEqual(localImg.toLocalImageUrl('/tmp/a.png'), null);
  assert.strictEqual(localImg.toLocalImageUrl('https://example.com/a.png'), null);
  assert.strictEqual(localImg.isRelativeSrc('./images/a.png'), true);
  assert.strictEqual(localImg.isRelativeSrc('images/a.png'), true);
  assert.strictEqual(localImg.isRelativeSrc('https://example.com/a.png'), false);
  assert.strictEqual(localImg.isRelativeSrc('data:image/png;base64,AAA'), false);
  assert.strictEqual(localImg.isJxlImageSource('photo.jxl'), true);
  assert.strictEqual(localImg.isJxlImageSource('photo.JXL?v=1'), true);
  assert.strictEqual(localImg.isJxlImageSource('photo.png'), false);
}

// ---- 6. L0 同梱サンプルに独自 HTML class が含まれないこと（TC-MARKDOWN-018, 020）----
{
  const samplesDir = path.join(ROOT, 'public', 'samples');
  for (const name of fs.readdirSync(samplesDir).filter(f => f.endsWith('.md'))) {
    const content = fs.readFileSync(path.join(samplesDir, name), 'utf8');
    // コードフェンス外に独自 class= 属性付き生 HTML がないこと
    const outsideFence = content.replace(/```[\s\S]*?```/g, '').replace(/~~~[\s\S]*?~~~/g, '');
    assert.ok(!/<[a-z][^>]*\bclass\s*=/i.test(outsideFence), `${name} のコードブロック外に独自 class= HTML が含まれています`);
  }
}

// ---- 7. emoji.ts（Marked 18.4+ URL 内ショートコード非変換回帰: TC-MARKDOWN-028）----
{
  const { Marked } = require('marked');
  const emojiMod = loadTsModule('src/ts/markdown/emoji.ts', {
    globals: {
      window: { LucivoEmoji: { lookup: name => (name === 'rocket' ? '🚀' : name === '+1' ? '👍' : null) } }
    }
  });
  const m = new Marked();
  m.use({ extensions: [emojiMod.emojiExtension] });
  const html = m.parseInline('コード `:rocket:` と URL https://example.com/a:rocket:b の後に :rocket: と :+1: と時刻 10:30:15。');
  assert.ok(html.includes('<code>:rocket:</code>'), 'インラインコード内ショートコードが維持されること');
  assert.ok(html.includes('<a href="https://example.com/a:rocket:b">https://example.com/a:rocket:b</a>'), 'URL 内の :rocket: がオートリンクのまま維持されること');
  assert.ok(html.includes('aria-label="rocket">🚀</span>'), 'URL 外の :rocket: が絵文字へ変換されること');
  assert.ok(html.includes('aria-label="+1">👍</span>'), '数値系ショートコード :+1: が絵文字へ変換されること');
  assert.ok(html.includes('10:30:15'), '時刻の :30: が維持されること');
}

console.log('markdown-extensions.test.cjs: all assertions passed');
