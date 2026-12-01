/**
 * tests/third-party-licenses.test.cjs
 *
 * public/THIRD_PARTY_LICENSES.txt の網羅性・版一致・本文有無の単体テスト（NFR-008, DD-DELIVERY-013, TC-DELIVERY-024）。
 * 実行: node tests/third-party-licenses.test.cjs
 */
'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const esbuild = require('esbuild');

const ROOT = path.resolve(__dirname, '..');
const MODULES = path.join(ROOT, 'node_modules');
const LICENSES_FILE = path.join(ROOT, 'public', 'THIRD_PARTY_LICENSES.txt');

const VENDOR_PACKAGES = [
  'marked',
  'dompurify',
  'mermaid',
  'katex',
  '@fontsource-variable/inter',
  '@fontsource-variable/jetbrains-mono',
  '@fontsource-variable/m-plus-1-code',
  '@fontsource-variable/noto-sans-jp',
  '@fontsource-variable/plus-jakarta-sans'
];

function collectBundledPackages(entryRelPath) {
  const { metafile } = esbuild.buildSync({
    entryPoints: [path.join(ROOT, entryRelPath)],
    bundle: true,
    format: 'iife',
    platform: 'browser',
    write: false,
    metafile: true
  });
  const pkgs = new Set();
  for (const input of Object.keys(metafile.inputs)) {
    const m = /node_modules[\\/]((?:@[^\\/]+[\\/])?[^\\/]+)/.exec(input);
    if (m) pkgs.add(m[1].replace(/\\/g, '/'));
  }
  return [...pkgs].sort();
}

function parseLicenseSections(rawText) {
  const text = rawText.replace(/\r\n/g, '\n');
  const sep = '='.repeat(72);
  const headerRe = new RegExp(`^${sep}\\n([^\\n]+)\\n${sep}\\n\\n`, 'gm');
  const matches = [];
  let m;
  while ((m = headerRe.exec(text)) !== null) {
    matches.push({ header: m[1].trim(), start: m.index, bodyStart: headerRe.lastIndex });
  }
  const sections = new Map();
  for (let i = 0; i < matches.length; i++) {
    const cur = matches[i];
    const bodyEnd = i + 1 < matches.length ? matches[i + 1].start : text.length;
    const body = text.slice(cur.bodyStart, bodyEnd).trim();
    assert.ok(!sections.has(cur.header), `重複したライセンス節があります: ${cur.header}`);
    sections.set(cur.header, body);
  }
  return sections;
}

function run() {
  assert.ok(fs.existsSync(LICENSES_FILE), 'public/THIRD_PARTY_LICENSES.txt が存在すること');
  const text = fs.readFileSync(LICENSES_FILE, 'utf8').replace(/\r\n/g, '\n');
  assert.ok(
    text.startsWith('Lucivo に同梱している第三者のソフトウェアとフォントのライセンスです。\n\n'),
    '冒頭の説明文が含まれること'
  );

  const expected = [...VENDOR_PACKAGES];
  for (const pkg of collectBundledPackages('src/ts/formatter/index.ts')) {
    if (!expected.includes(pkg)) expected.push(pkg);
  }

  const sections = parseLicenseSections(text);
  assert.strictEqual(
    sections.size,
    expected.length,
    `収録パッケージ数が一致すること（期待 ${expected.length}, 実際 ${sections.size}）`
  );

  for (const pkg of expected) {
    const pkgJsonPath = path.join(MODULES, pkg, 'package.json');
    const { version } = JSON.parse(fs.readFileSync(pkgJsonPath, 'utf8'));
    const key = `${pkg} ${version}`;
    assert.ok(sections.has(key), `パッケージと版が一致する節があること: ${key}`);
    const body = sections.get(key);
    assert.ok(body && body.length >= 20, `${key} のライセンス本文が空でないこと`);
  }

  console.log('third-party-licenses.test.cjs: all assertions passed');
}

run();
