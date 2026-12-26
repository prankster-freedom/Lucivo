// 版の算出とリリースの本文を確かめる（TC-DELIVERY-032・033）。
// （tools/version.cjs、tools/release-body.cjs、doc/3.sw_design_notes/features/delivery.md DD-DELIVERY-030・031）
const assert = require('assert');
const path = require('path');
const { spawnSync } = require('child_process');
const {
  canaryVersion,
  canaryPatch,
  vscodeCanaryDateCode,
  vscodeVersion,
  vscodeCanaryVersion,
  parseVersion
} = require('../tools/version.cjs');
const { extractSection, buildOfficialBody, buildCanaryBody, canaryFiles } = require('../tools/release-body.cjs');
const rootPackage = require('../package.json');

const ROOT = path.resolve(__dirname, '..');
const run = (script, args, opts = {}) => spawnSync(process.execPath, [path.join(ROOT, 'tools', script), ...args], { cwd: ROOT, encoding: 'utf8', ...opts });

// TC-DELIVERY-032: 版の算出
{
  // 2026-12-13 00:47（JST）＝ 2026-12-12 15:47（UTC）。47 分は 2820 秒で、1/1000 日（86.4 秒）単位で 32
  assert.strictEqual(canaryPatch(new Date('2026-12-12T15:47:00Z')), '261213032', 'P は JST の YYMMDDttt');
  assert.strictEqual(canaryVersion('0.3.1', new Date('2026-12-12T15:47:00Z')), '0.3.261213032', 'X.Y は渡した版のもの');
  const beforeMidnight = Number(canaryPatch(new Date('2026-12-12T14:59:59Z')));
  const afterMidnight = Number(canaryPatch(new Date('2026-12-12T15:00:00Z')));
  assert.strictEqual(beforeMidnight, 261212999, 'JST の 0 時の直前は前日の 999');
  assert.ok(afterMidnight > beforeMidnight, 'JST の 0 時をまたいでも増える');
  assert.ok(Number(canaryPatch(new Date('2027-01-01T00:00:00Z'))) > Number(canaryPatch(new Date('2026-12-31T14:00:00Z'))), '年をまたいでも増える');
  assert.ok(Number(canaryPatch(new Date('2099-12-31T14:59:59Z'))) <= 2147483647, '上限（2,147,483,647）を超えない');

  // VS Code 拡張用の PATCH 圧縮（Z * 10^8 + YYDDDttt）
  assert.strictEqual(vscodeCanaryDateCode(new Date('2026-12-12T15:47:00Z')), '26347032', '2026-12-13 00:47 JST は 347 日目の 032');
  assert.strictEqual(vscodeCanaryDateCode(new Date('2025-12-31T15:00:00Z')), '26001000', '2026-01-01 00:00 JST は 001 日目の 000');
  assert.strictEqual(vscodeCanaryDateCode(new Date('2028-12-31T14:59:59Z')), '28366999', 'うるう年 2028-12-31 JST は 366 日目の 999');
  assert.strictEqual(vscodeVersion('1.14.0'), '1.14.0', 'Z = 0 の正式版は X.Y.0');
  assert.strictEqual(vscodeVersion('1.14.1'), '1.14.100000000', 'Z = 1 の正式版は X.Y.100000000');
  assert.strictEqual(vscodeVersion('1.14.20'), '1.14.2000000000', 'Z = 20 は上限内');
  assert.strictEqual(vscodeCanaryVersion('1.14.0', new Date('2026-12-12T15:47:00Z')), '1.14.26347032', 'Z = 0 のプレリリース');
  assert.strictEqual(vscodeCanaryVersion('1.14.1', new Date('2026-12-12T15:47:00Z')), '1.14.126347032', 'Z = 1 のプレリリース');
  const maxVscode = vscodeCanaryVersion('1.14.20', new Date('2099-12-31T14:59:59Z'));
  assert.strictEqual(maxVscode, '1.14.2099365999', '2099 年末 Z = 20 の最大値');
  assert.ok(parseVersion(maxVscode)[2] <= 2147483647, 'VS Code 拡張版の最大値も 32-bit 上限以内');
  assert.ok(
    parseVersion(vscodeVersion('1.14.0'))[2] < parseVersion(vscodeCanaryVersion('1.14.0', new Date('2026-12-12T15:47:00Z')))[2] &&
    parseVersion(vscodeCanaryVersion('1.14.0', new Date('2026-12-12T15:47:00Z')))[2] < parseVersion(vscodeVersion('1.14.1'))[2] &&
    parseVersion(vscodeVersion('1.14.1'))[2] < parseVersion(vscodeCanaryVersion('1.14.1', new Date('2026-12-12T15:47:00Z')))[2],
    '正式版(Z) < プレリリース(Z) < 正式版(Z+1) の単調増加を満たす'
  );
  assert.throws(() => vscodeVersion('1.14.21'), /上限/, 'Z = 21 は PATCH 圧縮上限エラー');
  assert.throws(() => vscodeCanaryVersion('1.14.21', new Date('2026-12-12T15:47:00Z')), /上限/, 'Z = 21 のプレリリースも上限エラー');
  assert.throws(() => vscodeCanaryDateCode(new Date('2100-01-01T00:00:00Z')), /対応年/, '2100 年以降は対応年エラー');

  assert.throws(() => parseVersion('1.4'), /X\.Y\.Z/, 'X.Y.Z でない版は誤り');
  assert.throws(() => parseVersion('01.2.3'), /X\.Y\.Z/, '先頭の 0 は誤り');
  assert.throws(() => parseVersion('1.2.2147483648'), /上限/, '32 ビット符号付き整数の上限を超える版は誤り');

  const official = run('version.cjs', []);
  assert.strictEqual(official.status, 0);
  assert.strictEqual(official.stdout.trim(), rootPackage.version, '引数なしは package.json の版');
  const canary = run('version.cjs', ['--canary', '--at', '2026-12-12T15:47:00Z', '-'], { input: '{"version":"1.4.0"}' });
  assert.strictEqual(canary.status, 0);
  assert.strictEqual(canary.stdout.trim(), '1.4.261213032', '標準入力の版から Canary の版を出す');
  const vscodeOfficial = run('version.cjs', ['--vscode', '-'], { input: '{"version":"1.4.1"}' });
  assert.strictEqual(vscodeOfficial.status, 0);
  assert.strictEqual(vscodeOfficial.stdout.trim(), '1.4.100000000', '--vscode は正式版の圧縮版を出す');
  const vscodeCanary = run('version.cjs', ['--vscode', '--canary', '--at', '2026-12-12T15:47:00Z', '-'], { input: '{"version":"1.4.1"}' });
  assert.strictEqual(vscodeCanary.status, 0);
  assert.strictEqual(vscodeCanary.stdout.trim(), '1.4.126347032', '--vscode --canary はプレリリース版の圧縮版を出す');
  const bad = run('version.cjs', ['-'], { input: '{"version":"1.4"}' });
  assert.notStrictEqual(bad.status, 0, 'X.Y.Z でない版は終了コードが 0 でない');
  const unknownFlag = run('version.cjs', ['--unknown']);
  assert.notStrictEqual(unknownFlag.status, 0, '不明なオプションは終了コードが 0 でない');
}

// TC-DELIVERY-033: リリースの本文
{
  const notesJa = '# リリースノート\n\n## 1.2.0（2026-12-01）\n\n- feat: 新しい機能を追加しました\n\n## 1.1.0（2026-11-01）\n\n- fix: 直しました\n';
  const notesEn = '# Release Notes\n\n## 1.2.0 (2026-12-01)\n\n- feat: Added a feature\n';
  assert.strictEqual(extractSection(notesJa, '1.2.0'), '## 1.2.0（2026-12-01）\n\n- feat: 新しい機能を追加しました', '該当の版の節だけを取り出す');
  assert.strictEqual(extractSection(notesJa, '1.1.0'), '## 1.1.0（2026-11-01）\n\n- fix: 直しました', '最後の節も取り出す');
  assert.strictEqual(extractSection(notesJa, '1.2'), null, '版の一部では一致しない');
  assert.strictEqual(extractSection('## 1.2.10（2027-01-01）\n\n- a\n\n## 1.2.1（2026-12-02）\n\n- b\n', '1.2.1'), '## 1.2.1（2026-12-02）\n\n- b', '1.2.1 は 1.2.10 に一致しない');
  assert.strictEqual(extractSection(notesJa, '9.9.9'), null, 'ない版は null');

  const body = buildOfficialBody({ version: '1.2.0', tag: 'lucivo-v1.2.0', repo: 'o/r', notesJa, notesEn });
  const order = ['## How to Use the Standalone Edition (ZIP)', '- feat: Added a feature', '---', '## スタンドアロン版（ZIP）の使い方', '- feat: 新しい機能を追加しました'];
  let last = -1;
  for (const s of order) {
    const i = body.indexOf(s);
    assert.ok(i > last, `正式版の本文の順序: ${s}`);
    last = i;
  }
  assert.ok(body.includes('https://github.com/o/r/releases/download/lucivo-v1.2.0/Lucivo-v1.2.0.zip'), 'ZIP の取得先');
  assert.ok(body.includes('Lucivo-vscode-v1.2.0.vsix'), 'VS Code 拡張版の案内');
  assert.throws(() => buildOfficialBody({ version: '9.9.9', tag: 't', repo: 'o/r', notesJa, notesEn }), /9\.9\.9/, '日本語の節がなければ誤り');

  const missing = run('release-body.cjs', ['9.9.9', 't', 'o/r', path.join(require('os').tmpdir(), 'lucivo-release-body-test.md')]);
  assert.strictEqual(missing.status, 1, '節のない版は終了コード 1（ビルドの前に止める）');

  const canaryBody = buildCanaryBody({ version: '1.4.261213032', label: '1.4.261213032-canary (build id: 42)', sha: 'abc1234' });
  const files = canaryFiles('1.4.261213032');
  for (const s of ['1.4.261213032-canary (build id: 42)', 'abc1234', files.zip, '/preview/']) {
    assert.ok(canaryBody.includes(s), `Canary の本文（既定）に ${s} を含む`);
  }
  assert.ok(!canaryBody.includes(files.vsix), 'Canary の本文（既定）には .vsix の案内を含まない');
  const canaryBodyWithVscode = buildCanaryBody({ version: '1.4.261213032', label: '1.4.261213032-canary (build id: 42)', sha: 'abc1234', includeVscode: true });
  for (const s of ['1.4.261213032-canary (build id: 42)', 'abc1234', files.zip, files.vsix, '/preview/']) {
    assert.ok(canaryBodyWithVscode.includes(s), `Canary の本文（VS Code あり）に ${s} を含む`);
  }
  const tmpDefault = path.join(require('os').tmpdir(), 'lucivo-canary-body-default.md');
  const tmpVscode = path.join(require('os').tmpdir(), 'lucivo-canary-body-vscode.md');
  const cliDefault = run('release-body.cjs', ['1.4.261213032', 'lucivo-canary-v1.4.261213032', 'o/r', tmpDefault, '--canary', '1.4.261213032-canary (build id: 42)', 'abc1234']);
  assert.strictEqual(cliDefault.status, 0, 'CLI --canary 単体は成功する');
  assert.ok(!require('fs').readFileSync(tmpDefault, 'utf8').includes(files.vsix), 'CLI --canary 単体は .vsix を含まない');
  const cliVscode = run('release-body.cjs', ['1.4.261213032', 'lucivo-canary-v1.4.261213032', 'o/r', tmpVscode, '--canary', '1.4.261213032-canary (build id: 42)', 'abc1234', '--with-vscode']);
  assert.strictEqual(cliVscode.status, 0, 'CLI --canary --with-vscode は成功する');
  assert.ok(require('fs').readFileSync(tmpVscode, 'utf8').includes(files.vsix), 'CLI --canary --with-vscode は .vsix を含む');
  assert.strictEqual(files.zip, 'Lucivo-canary-v1.4.261213032.zip');
  assert.strictEqual(files.vsix, 'Lucivo-canary-vscode-v1.4.261213032.vsix');
}

// TC-DELIVERY-034: スタンドアロン版の更新確認における正式版と Canary の問い合わせ先の分離
{
  const vm = require('vm');
  const esbuild = require('esbuild');
  const built = esbuild.buildSync({
    entryPoints: [path.join(ROOT, 'src', 'ts', 'ui', 'update-check.ts')],
    bundle: true,
    format: 'cjs',
    platform: 'node',
    write: false,
    define: { __LUCIVO_VERSION__: JSON.stringify('1.4.261213032-canary (build id: 42)') }
  });
  const mod = { exports: {} };
  vm.runInNewContext(built.outputFiles[0].text, { module: mod, exports: mod.exports, require, console });
  const uc = mod.exports;

  assert.strictEqual(uc.isCanaryBuild('1.4.261213032-canary (build id: 42)'), true);
  assert.strictEqual(uc.isCanaryBuild('1.4.0 (build id: 42)'), false);
  assert.strictEqual(uc.resolveReleaseApiUrl('1.4.0 (build id: 42)'), uc.LATEST_RELEASE_API, '正式版は latest API');
  assert.strictEqual(uc.resolveReleaseApiUrl('1.4.261213032-canary (build id: 42)'), uc.CANARY_RELEASE_API, 'Canary は releases 一覧 API');

  const sameCanary = uc.extractReleaseVersion([
    { tag_name: 'lucivo-v1.4.0', name: 'Lucivo 1.4.0', prerelease: false, draft: false },
    { tag_name: 'lucivo-canary-v1.4.261213032', name: 'Lucivo Canary 1.4.261213032-canary (build id: 42)', prerelease: true, draft: false }
  ], true);
  assert.strictEqual(sameCanary, '1.4.261213032-canary');
  assert.strictEqual(uc.compareVersions(sameCanary, '1.4.261213032-canary (build id: 42)'), 0, '同じ Canary ビルドは最新と判定する');

  const newerCanary = uc.extractReleaseVersion([
    { tag_name: 'lucivo-canary-v1.4.261214100', name: 'Lucivo Canary 1.4.261214100-canary (build id: 55)', prerelease: true, draft: false },
    { tag_name: 'lucivo-v1.4.0', name: 'Lucivo 1.4.0', prerelease: false, draft: false }
  ], true);
  assert.ok(uc.compareVersions(newerCanary, '1.4.261213032-canary (build id: 42)') > 0, 'より新しい Canary ビルドを検知する');

  const officialVer = uc.extractReleaseVersion({ tag_name: 'lucivo-v1.4.1', name: 'Lucivo 1.4.1' }, false);
  assert.strictEqual(officialVer, '1.4.1');
  assert.ok(uc.compareVersions(officialVer, '1.4.0 (build id: 10)') > 0, '正式版の PATCH 更新を検知する');
}

console.log('release-tools tests passed (TC-DELIVERY-032, TC-DELIVERY-033, TC-DELIVERY-034)');
