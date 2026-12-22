/**
 * tests/url-loader.test.cjs
 *
 * src/ts/ui/url-loader.ts の単体テスト（FR-FILEIO-013, DD-FILEIO-070, #370, TC-FILEIO-056）。
 * 実行: node tests/url-loader.test.cjs
 */
'use strict';

const assert = require('assert');
const path = require('path');
const esbuild = require('esbuild');

const ROOT = path.resolve(__dirname, '..');

function loadUrlLoader() {
  const result = esbuild.buildSync({
    entryPoints: [path.join(ROOT, 'src/ts/ui/url-loader.ts')],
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

async function run() {
  const {
    parseGitHubTreeUrl,
    matchLongestBranchRef,
    resolveGitHubTreeSpec,
    makeGitHubRawUrl
  } = loadUrlLoader();

  // 1. matchLongestBranchRef: 最長一致・'/' 境目の誤一致防止・ルート指定
  assert.deepStrictEqual(
    matchLongestBranchRef(
      ['feature', 'Gemini-color-tones-review', 'doc', '0.DTP'],
      [
        'refs/heads/feature',
        'refs/heads/feature/Gemini',
        'refs/heads/feature/Gemini-color-tones-review',
        'refs/heads/feature/Gemini-color-tones-review-extra'
      ]
    ),
    { ref: 'feature/Gemini-color-tones-review', basePath: 'doc/0.DTP' },
    'スラッシュ入りブランチ名の最長一致かつ "/" 境目でのみ一致すること'
  );

  assert.deepStrictEqual(
    matchLongestBranchRef(
      ['feature', 'foo'],
      ['refs/heads/feature/foo']
    ),
    { ref: 'feature/foo', basePath: '' },
    'ブランチ直下（basePath 空）も一致すること'
  );

  assert.strictEqual(
    matchLongestBranchRef(
      ['feature', 'foobar', 'doc'],
      ['refs/heads/feature/foo']
    ),
    null,
    '部分文字列の誤一致（feature/foo が feature/foobar に当たらない）を防ぐこと'
  );

  // 2. makeGitHubRawUrl: スラッシュ入り ref のセグメント単位エンコード
  assert.strictEqual(
    makeGitHubRawUrl('owner', 'repo', 'feature/Gemini-color-tones', 'doc/README.md'),
    'https://raw.githubusercontent.com/owner/repo/feature/Gemini-color-tones/doc/README.md',
    'makeGitHubRawUrl がスラッシュ入りブランチ名を正しく組み立てること'
  );

  // 3. resolveGitHubTreeSpec: 1 セグメントのみ（/tree/main）では matching-refs を呼ばない
  let called = 0;
  const rootSpec = await resolveGitHubTreeSpec(
    new URL('https://github.com/prankster-freedom/Lucivo/tree/main'),
    async () => { called++; return { ok: true, status: 200, json: async () => [] }; }
  );
  assert.strictEqual(called, 0, '/tree/<single> では不要な API 呼び出しを行わないこと');
  assert.deepStrictEqual(rootSpec, { owner: 'prankster-freedom', repo: 'Lucivo', ref: 'main', basePath: '' });

  // 4. resolveGitHubTreeSpec: matching-refs でスラッシュ入りブランチ名を解決
  const requestedUrls = [];
  const resolved = await resolveGitHubTreeSpec(
    new URL('https://github.com/prankster-freedom/Lucivo/tree/feature/Gemini-color-tones-review/doc/0.DTP/assets/color-tones'),
    async u => {
      requestedUrls.push(u);
      return {
        ok: true,
        status: 200,
        json: async () => [
          { ref: 'refs/heads/feature/pre-test' },
          { ref: 'refs/heads/feature/Gemini-color-tones-review' }
        ]
      };
    }
  );
  assert.strictEqual(requestedUrls.length, 1);
  assert.ok(requestedUrls[0].includes('/git/matching-refs/heads/feature?per_page=100&page=1'));
  assert.deepStrictEqual(resolved, {
    owner: 'prankster-freedom',
    repo: 'Lucivo',
    ref: 'feature/Gemini-color-tones-review',
    basePath: 'doc/0.DTP/assets/color-tones'
  });

  // 5. resolveGitHubTreeSpec: 複数ページネーションと上限（maxPages=3）
  const pagedCalls = [];
  const paged = await resolveGitHubTreeSpec(
    new URL('https://github.com/o/r/tree/feature/deep/branch/sub'),
    async u => {
      pagedCalls.push(u);
      const page = Number(new URL(u).searchParams.get('page'));
      if (page === 1) {
        return { ok: true, status: 200, json: async () => Array.from({ length: 100 }, (_, i) => ({ ref: `refs/heads/feature/b-${i}` })) };
      }
      return { ok: true, status: 200, json: async () => [{ ref: 'refs/heads/feature/deep/branch' }] };
    },
    5000,
    3
  );
  assert.strictEqual(pagedCalls.length, 2, '2 ページ目で 100 件未満になったら終了すること');
  assert.deepStrictEqual(paged, { owner: 'o', repo: 'r', ref: 'feature/deep/branch', basePath: 'sub' });

  // 6. resolveGitHubTreeSpec: タグやコミット SHA（一致なし）・404 失敗時は parseGitHubTreeUrl の既定解釈へフォールバック
  const fallbackSpec = await resolveGitHubTreeSpec(
    new URL('https://github.com/o/r/tree/abc1234/docs/guide'),
    async () => ({ ok: true, status: 200, json: async () => [] })
  );
  assert.deepStrictEqual(fallbackSpec, parseGitHubTreeUrl(new URL('https://github.com/o/r/tree/abc1234/docs/guide')));

  const errFallback = await resolveGitHubTreeSpec(
    new URL('https://github.com/o/r/tree/v1.0.0/docs'),
    async () => ({ ok: false, status: 404, json: async () => ({}) })
  );
  assert.deepStrictEqual(errFallback, { owner: 'o', repo: 'r', ref: 'v1.0.0', basePath: 'docs' });

  // 7. resolveGitHubTreeSpec: 403 / 429 レート制限時は GITHUB_RATE_LIMIT を送出
  await assert.rejects(
    () => resolveGitHubTreeSpec(
      new URL('https://github.com/o/r/tree/feature/x/docs'),
      async () => ({ ok: false, status: 403, json: async () => ({}) })
    ),
    /GITHUB_RATE_LIMIT/,
    'HTTP 403 時は GITHUB_RATE_LIMIT エラーを送出すること'
  );

  // 8. present パラメータの解析と URL 同期での削除（FR-STAGE-009）
  const { parseDisplayStateParams, buildAppUrlWithState } = loadUrlLoader();
  const presentParsed = parseDisplayStateParams(
    '?mode=visual&theme=dark&present=MUSEUM-WALK',
    '',
    ['shapes', 'cards'],
    ['default'],
    ['museum-walk']
  );
  assert.deepStrictEqual(
    presentParsed,
    { isVisualMode: true, appearance: 'dark', present: 'museum-walk' },
    '登録された present ID が小文字正規化されて抽出されること'
  );
  const invalidPresent = parseDisplayStateParams(
    '?present=unknown-mode',
    '',
    ['shapes'],
    ['default'],
    ['museum-walk']
  );
  assert.strictEqual(invalidPresent.present, undefined, '未登録の present 値は無視されること');
  const syncedUrl = buildAppUrlWithState(
    'https://example.com/?url=https%3A%2F%2Fraw.githubusercontent.com%2Fo%2Fr%2Fmain%2Fa.md&mode=visual&theme=dark&present=museum-walk#present=museum-walk',
    { isVisualMode: true, appearance: 'dark', infographicStyle: 'shapes', tone: 'default', viewMode: 'split', lang: 'ja' },
    'https://raw.githubusercontent.com/o/r/main/a.md',
    'split'
  );
  assert.ok(!syncedUrl.includes('present='), 'buildAppUrlWithState がクエリおよびハッシュから present を取り除くこと');

  // 言語別のページ（FR-I18N-001, ARC-DELIVERY-009）: 言語をパスの言語のディレクトリで表し、lang を付けない。クエリと # は保つ
  const baseState = { isVisualMode: true, appearance: 'light', infographicStyle: 'minimalism', tone: 'default', viewMode: 'split', visualLayout: 'scroll' };
  assert.strictEqual(
    buildAppUrlWithState('https://example.com/Lucivo/preview/ja/?mode=visual#memo', { ...baseState, lang: 'en', pageLang: 'ja' }, null, 'split'),
    'https://example.com/Lucivo/preview/en/#memo',
    '言語別のページでは /ja/ を /en/ に書き換え、既定の Visual モードでは mode を省くこと'
  );
  assert.strictEqual(
    buildAppUrlWithState('https://example.com/Lucivo/en/?lang=en&mode=visual', { ...baseState, lang: 'ja', pageLang: 'en' }, null, 'split'),
    'https://example.com/Lucivo/ja/',
    '言語別のページでは lang を消すこと'
  );
  assert.strictEqual(
    buildAppUrlWithState('https://example.com/Lucivo/ja/', { ...baseState, isVisualMode: false, lang: 'ja', pageLang: 'ja' }, null, 'split'),
    'https://example.com/Lucivo/ja/?mode=fast',
    '高速モードのときは mode=fast を書くこと'
  );
  assert.strictEqual(
    buildAppUrlWithState('file:///C:/Lucivo/public/ja/index.html', { ...baseState, lang: 'en', pageLang: 'ja' }, null, 'split'),
    'file:///C:/Lucivo/public/en/index.html',
    'file: の言語別のページでは index.html を残すこと'
  );
  assert.strictEqual(
    buildAppUrlWithState('file:///C:/Lucivo/dist/index.html', { ...baseState, lang: 'en', pageLang: null }, null, 'split'),
    'file:///C:/Lucivo/dist/index.html?lang=en',
    'スタンドアロン版は従来どおり lang=en を書くこと'
  );

  // 誌面用途（FR-VISUAL-014, FR-VISUAL-015, FR-WORKSPACE-007）:
  // layout=slide / scroll / a4-portrait-1col / a4-portrait-2col / a4-landscape-2col を受け付け、
  // 旧 layout=single / page および ratio パラメータは無視・除去する。既定 scroll は URL に書かない
  assert.deepStrictEqual(
    parseDisplayStateParams('?layout=slide', '', ['shapes'], ['default']),
    { visualLayout: 'slide', isVisualMode: true },
    'layout=slide を読み、mode 未指定時は isVisualMode=true にすること'
  );
  assert.deepStrictEqual(
    parseDisplayStateParams('?layout=A4-PORTRAIT-2COL', '', ['shapes'], ['default']),
    { visualLayout: 'a4-portrait-2col', isVisualMode: true },
    '大文字小文字を問わず layout=a4-portrait-2col を読むこと'
  );
  assert.deepStrictEqual(
    parseDisplayStateParams('?mode=fast&layout=a4-landscape-2col', '', ['shapes'], ['default']),
    { visualLayout: 'a4-landscape-2col', isVisualMode: false },
    'mode=fast 明示時は isVisualMode=false を優先すること'
  );
  assert.deepStrictEqual(
    parseDisplayStateParams('', '#layout=a4-portrait-1col', ['shapes'], ['default']),
    { visualLayout: 'a4-portrait-1col', isVisualMode: true },
    'ハッシュの layout も読むこと'
  );
  assert.deepStrictEqual(
    parseDisplayStateParams('?layout=scroll', '', ['shapes'], ['default']),
    { visualLayout: 'scroll' },
    '既定の layout=scroll 指定時は mode 未指定なら isVisualMode を強制しないこと'
  );
  assert.deepStrictEqual(
    parseDisplayStateParams('?layout=single&ratio=10:16', '#layout=page&ratio=16:10', ['shapes'], ['default']),
    {},
    '廃止された layout=single / page および ratio パラメータは無視すること'
  );
  assert.strictEqual(
    buildAppUrlWithState('https://example.com/ja/', { ...baseState, visualLayout: 'a4-portrait-2col', lang: 'ja', pageLang: 'ja' }, null, 'split'),
    'https://example.com/ja/?layout=a4-portrait-2col',
    'scroll 以外の誌面用途は layout パラメータとして書くこと'
  );
  assert.strictEqual(
    buildAppUrlWithState('https://example.com/ja/?mode=visual&layout=slide&ratio=10:16#ratio=16:10', { ...baseState, visualLayout: 'scroll', lang: 'ja', pageLang: 'ja' }, null, 'split'),
    'https://example.com/ja/',
    '既定の scroll のときは layout を消し、クエリとハッシュから旧 ratio も取り除くこと'
  );

  // fetchMarkdownFromUrl: credentials: 'omit' 明示とプロトコル再検証（#528）
  const { fetchMarkdownFromUrl } = loadUrlLoader();
  const origFetch = globalThis.fetch;
  try {
    let seenUrl = '';
    let seenInit = null;
    globalThis.fetch = async (u, init) => {
      seenUrl = u;
      seenInit = init;
      return {
        ok: true,
        status: 200,
        arrayBuffer: async () => new TextEncoder().encode('# Hello').buffer
      };
    };
    const fetched = await fetchMarkdownFromUrl(new URL('https://example.com/docs/readme.md'));
    assert.strictEqual(seenUrl, 'https://example.com/docs/readme.md');
    assert.strictEqual(seenInit.credentials, 'omit', 'fetchMarkdownFromUrl が credentials: omit を指定すること');
    assert.strictEqual(seenInit.cache, 'no-store');
    assert.strictEqual(fetched.fileName, 'readme.md');

    await assert.rejects(
      () => fetchMarkdownFromUrl(new URL('javascript:alert(1)')),
      /Unsupported URL protocol/,
      'http/https 以外のプロトコルは fetch 前に拒否すること'
    );
    await assert.rejects(
      () => fetchMarkdownFromUrl(new URL('file:///etc/passwd')),
      /Unsupported URL protocol/,
      'file: プロトコルは fetch 前に拒否すること'
    );
  } finally {
    globalThis.fetch = origFetch;
  }

  console.log('url-loader.test.cjs: all assertions passed');
}

run().catch(err => {
  console.error(err);
  process.exit(1);
});
