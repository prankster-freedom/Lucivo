/**
 * tests/github-diff-url.test.cjs
 *
 * src/ts/ui/github-diff-url.ts の L1 単体テスト（TC-DIFF-005, FR-DIFF-006, ARC-DIFF-005）。
 * 実行: node tests/github-diff-url.test.cjs
 */
'use strict';

const assert = require('assert');
const crypto = require('crypto');
const path = require('path');
const esbuild = require('esbuild');

const ROOT = path.resolve(__dirname, '..');

function loadModule() {
  const result = esbuild.buildSync({
    entryPoints: [path.join(ROOT, 'src/ts/ui/github-diff-url.ts')],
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
    sha256HexUtf8,
    parseGitHubDiffUrl,
    matchDiffHashToFile,
    fetchGitHubDiffMetadata,
    fetchGitHubDiffFilePair
  } = loadModule();

  // 1. 純 TS SHA-256 検証（例示 URL ハッシュ・Node crypto 相互検証）
  assert.strictEqual(
    sha256HexUtf8('AGENTS.repo.md'),
    'c3ed619128d967273264ed8c4468210161db487bc6311f408ced0c1cdfe2a8f2',
    'AGENTS.repo.md の SHA-256 が GitHub #diff- ハッシュと完全一致すること'
  );
  for (const sample of ['', 'abc', 'doc/日本語ファイル.md', 'a'.repeat(200)]) {
    const expected = crypto.createHash('sha256').update(sample, 'utf8').digest('hex');
    assert.strictEqual(sha256HexUtf8(sample), expected, `SHA-256 一致: ${sample.slice(0, 20)}`);
  }

  // 2. parseGitHubDiffUrl: commit / compare / pull / 対象外
  const exampleUrl = 'https://github.com/prankster-freedom/Lucivo/commit/418a2a2a5466af93faf2a89d8c4a906467364a0e#diff-c3ed619128d967273264ed8c4468210161db487bc6311f408ced0c1cdfe2a8f2';
  assert.deepStrictEqual(parseGitHubDiffUrl(new URL(exampleUrl)), {
    kind: 'commit',
    owner: 'prankster-freedom',
    repo: 'Lucivo',
    sha: '418a2a2a5466af93faf2a89d8c4a906467364a0e',
    diffHash: 'c3ed619128d967273264ed8c4468210161db487bc6311f408ced0c1cdfe2a8f2',
    originalUrl: exampleUrl
  });

  // 行番号サフィックス付き・大文字 hex 正規化
  const lineHashUrl = 'https://github.com/o/r/commit/abc123#diff-C3ED619128D967273264ED8C4468210161DB487BC6311F408CED0C1CDFE2A8F2R42';
  assert.strictEqual(
    parseGitHubDiffUrl(new URL(lineHashUrl)).diffHash,
    'c3ed619128d967273264ed8c4468210161db487bc6311f408ced0c1cdfe2a8f2'
  );

  // compare URL（スラッシュ入りブランチ対応）
  const cmpSpec = parseGitHubDiffUrl(new URL('https://github.com/o/r/compare/main...feature/diff-test'));
  assert.strictEqual(cmpSpec.kind, 'compare');
  assert.strictEqual(cmpSpec.base, 'main');
  assert.strictEqual(cmpSpec.head, 'feature/diff-test');

  // ハッシュなしコミット URL
  const plainCommit = parseGitHubDiffUrl(new URL('https://github.com/prankster-freedom/Lucivo/commit/3474affc02d747494781826fd0abbdc3559d47d6'));
  assert.strictEqual(plainCommit.kind, 'commit');
  assert.strictEqual(plainCommit.sha, '3474affc02d747494781826fd0abbdc3559d47d6');
  assert.strictEqual(plainCommit.diffHash, null);

  // PR トップ URL / PR changes / PR files / PR commits
  const prTop = parseGitHubDiffUrl(new URL('https://github.com/prankster-freedom/Lucivo/pull/712'));
  assert.strictEqual(prTop.kind, 'pr');
  assert.strictEqual(prTop.pullNumber, 712);
  assert.strictEqual(prTop.commitSha, null);
  assert.strictEqual(prTop.diffHash, null);

  const prChanges = parseGitHubDiffUrl(new URL('https://github.com/prankster-freedom/Lucivo/pull/712/changes'));
  assert.strictEqual(prChanges.kind, 'pr');
  assert.strictEqual(prChanges.pullNumber, 712);
  assert.strictEqual(prChanges.commitSha, null);
  assert.strictEqual(prChanges.diffHash, null);

  const prChangesHash = parseGitHubDiffUrl(new URL('https://github.com/prankster-freedom/Lucivo/pull/712/changes#diff-c3ed619128d967273264ed8c4468210161db487bc6311f408ced0c1cdfe2a8f2'));
  assert.strictEqual(prChangesHash.kind, 'pr');
  assert.strictEqual(prChangesHash.pullNumber, 712);
  assert.strictEqual(prChangesHash.diffHash, 'c3ed619128d967273264ed8c4468210161db487bc6311f408ced0c1cdfe2a8f2');

  const prFiles = parseGitHubDiffUrl(new URL('https://github.com/o/r/pull/26/files#diff-c3ed619128d967273264ed8c4468210161db487bc6311f408ced0c1cdfe2a8f2'));
  assert.strictEqual(prFiles.kind, 'pr');
  assert.strictEqual(prFiles.pullNumber, 26);
  assert.strictEqual(prFiles.commitSha, null);

  const prCommit = parseGitHubDiffUrl(new URL('https://github.com/o/r/pull/26/commits/deadbeef'));
  assert.strictEqual(prCommit.kind, 'pr');
  assert.strictEqual(prCommit.pullNumber, 26);
  assert.strictEqual(prCommit.commitSha, 'deadbeef');

  // 対象外 URL
  assert.strictEqual(parseGitHubDiffUrl(new URL('https://example.com/o/r/commit/abc')), null);
  assert.strictEqual(parseGitHubDiffUrl(new URL('https://github.com/o/r/blob/main/README.md')), null);
  assert.strictEqual(parseGitHubDiffUrl(new URL('https://github.com/o/r/tree/main/doc')), null);

  // 3. matchDiffHashToFile（現パス・リネーム前パス）
  const filesSample = [
    { filename: 'src/a.ts', status: 'modified' },
    { filename: 'doc/new.md', previousFilename: 'AGENTS.repo.md', status: 'renamed' }
  ];
  assert.strictEqual(
    matchDiffHashToFile(filesSample, 'c3ed619128d967273264ed8c4468210161db487bc6311f408ced0c1cdfe2a8f2').filename,
    'doc/new.md'
  );

  // 4. fetchGitHubDiffMetadata: commit（通常・初回・非 MD アンカー時フォールバック・エラー）
  const spec = parseGitHubDiffUrl(new URL(exampleUrl));
  const meta = await fetchGitHubDiffMetadata(spec, async () => ({
    ok: true,
    status: 200,
    json: async () => ({
      sha: '418a2a2a5466af93faf2a89d8c4a906467364a0e',
      parents: [{ sha: 'fb08678000000000000000000000000000000000' }],
      commit: { message: 'doc(agents): update rule\n\nbody' },
      files: [{ filename: 'AGENTS.repo.md', status: 'modified', additions: 1, deletions: 0 }]
    })
  }));
  assert.strictEqual(meta.baseSha, 'fb08678000000000000000000000000000000000');
  assert.strictEqual(meta.targetFile.filename, 'AGENTS.repo.md');
  assert.strictEqual(meta.title, 'doc(agents): update rule');

  // 非 MD ファイルがハッシュ指定された場合は markdownFiles[0] へフォールバック
  const tsHash = sha256HexUtf8('src/index.ts');
  const nonMdSpec = parseGitHubDiffUrl(new URL(`https://github.com/o/r/commit/abc123#diff-${tsHash}`));
  const nonMdMeta = await fetchGitHubDiffMetadata(nonMdSpec, async () => ({
    ok: true,
    status: 200,
    json: async () => ({
      sha: 'abc123',
      parents: [],
      commit: { message: 'initial commit' },
      files: [
        { filename: 'src/index.ts', status: 'added', additions: 10, deletions: 0 },
        { filename: 'README.md', status: 'added', additions: 5, deletions: 0 }
      ]
    })
  }));
  assert.strictEqual(nonMdMeta.baseSha, null, '初回コミットは baseSha null');
  assert.strictEqual(nonMdMeta.targetNonMarkdownPath, 'src/index.ts');
  assert.strictEqual(nonMdMeta.targetFile.filename, 'README.md');

  // Compare / PR API
  const cmpMeta = await fetchGitHubDiffMetadata(cmpSpec, async () => ({
    ok: true,
    status: 200,
    json: async () => ({
      merge_base_commit: { sha: 'base111' },
      commits: [{ sha: 'head222' }],
      files: [{ filename: 'doc/a.md', status: 'modified', additions: 2, deletions: 1 }]
    })
  }));
  assert.strictEqual(cmpMeta.baseSha, 'base111');
  assert.strictEqual(cmpMeta.headSha, 'head222');

  const prMeta = await fetchGitHubDiffMetadata(prFiles, async u => {
    if (u.includes('/files')) {
      return {
        ok: true,
        status: 200,
        json: async () => [{ filename: 'README.md', status: 'modified', additions: 3, deletions: 1 }]
      };
    }
    return {
      ok: true,
      status: 200,
      json: async () => ({ base: { sha: 'prbase' }, head: { sha: 'prhead' }, title: 'Add diff' })
    };
  });
  assert.strictEqual(prMeta.baseSha, 'prbase');
  assert.strictEqual(prMeta.headSha, 'prhead');
  assert.strictEqual(prMeta.title, '#26: Add diff');

  // エラー処理（403/429 → GITHUB_RATE_LIMIT、404 → GITHUB_NOT_FOUND）
  await assert.rejects(
    () => fetchGitHubDiffMetadata(spec, async () => ({ ok: false, status: 429 })),
    /GITHUB_RATE_LIMIT/
  );
  await assert.rejects(
    () => fetchGitHubDiffMetadata(spec, async () => ({ ok: false, status: 404 })),
    /GITHUB_NOT_FOUND/
  );

  // 5. fetchGitHubDiffFilePair（added / removed / renamed）
  const fetched = [];
  const encoder = new TextEncoder();
  const mockFetch = async u => {
    fetched.push(u);
    return { ok: true, status: 200, arrayBuffer: async () => encoder.encode(`content:${u}`).buffer };
  };

  const addedPair = await fetchGitHubDiffFilePair(meta, { filename: 'NEW.md', status: 'added', additions: 1, deletions: 0 }, mockFetch);
  assert.strictEqual(addedPair.leftUrl, null);
  assert.strictEqual(addedPair.leftBuffer, null);
  assert.ok(addedPair.rightUrl.endsWith(`/${meta.headSha}/NEW.md`));

  const removedPair = await fetchGitHubDiffFilePair(meta, { filename: 'OLD.md', status: 'removed', additions: 0, deletions: 1 }, mockFetch);
  assert.strictEqual(removedPair.rightUrl, null);
  assert.strictEqual(removedPair.rightBuffer, null);
  assert.ok(removedPair.leftUrl.endsWith(`/${meta.baseSha}/OLD.md`));

  const renamedPair = await fetchGitHubDiffFilePair(
    meta,
    { filename: 'doc/new.md', previousFilename: 'doc/old.md', status: 'renamed', additions: 0, deletions: 0 },
    mockFetch
  );
  assert.ok(renamedPair.leftUrl.endsWith(`/${meta.baseSha}/doc/old.md`));
  assert.ok(renamedPair.rightUrl.endsWith(`/${meta.headSha}/doc/new.md`));
  assert.strictEqual(fetched.length, 4);

  console.log('github-diff-url.test.cjs: ALL PASSED');
}

run().catch(err => {
  console.error(err);
  process.exit(1);
});
