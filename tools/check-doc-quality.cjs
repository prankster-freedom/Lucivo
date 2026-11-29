// Markdown 文書（と ID を書いたソース）の不備を検出する。検出だけで、ファイルは書き換えない。
// 使い方: node tools/check-doc-quality.cjs（不備があれば終了コード 1）。`npm run lint` から実行する。
// 検査の種類:
//   table-columns   表の行の列数が見出し行と違う。見出しに空の列がある（1 列め＝左上は許す）
//   table-padding   表のコードスパンの中のパディング・二重のバックスラッシュ（整形ツールが未エスケープの `|` を列の区切りと読んだ跡）
//   link            相対リンクの先のファイルがない
//   anchor          `#` 付きの相対リンクの先に、その見出しがない（GitHub の見出しの ID の規則）
//   dd-id           詳細設計の ID（DD-<DOMAIN>-<nnn>）の、定義がない参照・逆転した範囲・省略した番号の先の未定義・旧い略号の残り
// 背景: Issue #486 の Phase 3 のレビューで見つかった種類の不備を、機械で止めるため（phase5-reference の作業用スクリプトが出発点）。
// 表の整形ツール（agents-support-tools/md-table-align）は、未エスケープの `|` がある表を整形すると列が増え、
// 後から直しても空白や切り落とされた文が戻らない。そのため、検査は整形より先に行う。
'use strict';

const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT = path.join(__dirname, '..');

// ---- 除外（方式 (i): ファイル一覧をツールに持たせる） ----

// 検査の対象に含めないファイルと、その理由は DD-DELIVERY-021（doc/3.sw_design_notes/features/delivery.md）に書く。
// 履歴・素材・テスト用の入力で、意図して不整合や旧い記述を含む。
// tests/check-doc-quality.test.cjs は、検出させる不備の例を意図して含む
const SKIP_ALL = /^(tests\/check-doc-quality\.test\.cjs$|doc\/6\.change_request\/|doc\/0\.DTP\/assets\/|public\/samples\/|public\/vendor\/|tests\/fixtures\/|node_modules\/)/;

// 旧 ID と新 ID の対応表。旧 ID を書くのが意図どおりなので、旧い略号の検査から外す
// （doc/2.ARCHITECTURE.md と doc/1.SRS.md は付録 A、dd-id-migration.md と詳細設計の目次は移行表）
const OLD_ID_TABLE_FILES = new Set([
  'doc/1.SRS.md',
  'doc/2.ARCHITECTURE.md',
  'doc/3.sw_design_notes/README.md',
  'doc/3.sw_design_notes/dd-id-migration.md'
]);
// SRS の feature の「旧 ID」の列を持つ表
const OLD_ID_FILE_PATTERNS = [/^doc\/1\.SRS\/features\//];

// ---- 共通の部品 ----

const DOMAINS = 'WORKSPACE|FILEIO|MARKDOWN|MERMAID|STRUCTURIZR|VISUAL|STAGE|PRESENTMODE|I18N|DELIVERY';
const OLD_DD = /DD-(DIAG|FILE|VTPL|MD|FM|MATH|EDGE|SHOW|LIGHT|KEY|MWLK|OFF)-\d{3}/;
const DD_FULL = new RegExp(`DD-(${DOMAINS})-(\\d{3})`, 'g');
const DD_RANGE = new RegExp(`DD-(${DOMAINS})-(\\d{3})\`?(〜|・|、|, ?)\`?(?:DD-(?:${DOMAINS})-)?(\\d{3})\\b`, 'g');
const DD_DEFINITIONS = [
  new RegExp(`^\\| (DD-(?:${DOMAINS})-\\d{3}) \\|`),
  new RegExp(`^#{3,4} (DD-(?:${DOMAINS})-\\d{3})\\b`),
  new RegExp(`^- \\*\\*(DD-(?:${DOMAINS})-\\d{3})（`)
];

// コードフェンスの内側の行を true にした配列。閉じるフェンスは、開いたフェンスと同じ種類で同じ長さ以上
function fenceStates(lines) {
  const states = [];
  let open = null;
  for (const line of lines) {
    const m = line.match(/^ {0,3}(`{3,}|~{3,})/);
    if (open) {
      states.push(true);
      if (m && m[1][0] === open.char && m[1].length >= open.len && /^ {0,3}[`~]+\s*$/.test(line)) open = null;
    } else if (m) {
      states.push(true);
      open = { char: m[1][0], len: m[1].length };
    } else {
      states.push(false);
    }
  }
  return states;
}

// コードスパン（バッククォートの連なりの長さが同じもので閉じる）を取り除く
function stripCodeSpans(line) {
  return line.replace(/(`+)(?!`)(.+?)(?<!`)\1(?!`)/g, '');
}

// GitHub の見出しの ID の規則
function slug(heading) {
  return heading
    .trim()
    .toLowerCase()
    .replace(/`/g, '')
    .replace(/[^\p{L}\p{N}\s_-]/gu, '')
    .replace(/\s/g, '-');
}

function anchorsOf(text) {
  const lines = text.split('\n');
  const fence = fenceStates(lines);
  const set = new Set();
  const seen = {};
  lines.forEach((l, i) => {
    const m = !fence[i] && l.match(/^#{1,6}\s+(.*)$/);
    if (!m) return;
    const s = slug(m[1].replace(/\[([^\]]*)\]\([^)]*\)/g, '$1'));
    const n = seen[s] || 0;
    seen[s] = n + 1;
    set.add(n ? `${s}-${n}` : s);
  });
  return set;
}

// ---- 検査（行の配列を受け取り、{ line, kind, message } の配列を返す。line は 1 始まり） ----

function checkTableColumns(lines, fence) {
  const out = [];
  let cols = 0;
  let inTable = false;
  lines.forEach((line, i) => {
    if (fence[i] || !line.startsWith('|')) { inTable = false; return; }
    const n = (line.replace(/\\\|/g, '').match(/\|/g) || []).length - 1;
    if (!inTable) {
      cols = n;
      inTable = true;
      // 1 列め（左上）は、行見出しの表で意図して空にするため許す。2 列め以降の空は、整形ツールが列を増やした跡
      if (line.split('|').slice(2, -1).some(c => c.trim() === '')) {
        out.push({ line: i + 1, kind: 'table-columns', message: '見出しに空の列がある（1 列め以外）' });
      }
    } else if (n !== cols) {
      out.push({ line: i + 1, kind: 'table-columns', message: `列数 ${n}（表は ${cols}）` });
    }
  });
  return out;
}

// 整形ツールがコードスパンの中の | を区切りと読んだ跡: (1) 空白 2 個以上 + \|  (2) バックスラッシュ + 空白 + |  (3) \\ の直後の空白か |
const PADDING_PATTERNS = [
  [/ {2,}\\\|/, '空白 2 個以上の直後に \\|'],
  [/\\ +\|/, 'バックスラッシュ + 空白 + |'],
  [/\\\\[ |]/, '二重のバックスラッシュの直後に空白か |']
];
function checkTablePadding(lines, fence) {
  const out = [];
  lines.forEach((line, i) => {
    if (fence[i] || !line.startsWith('|')) return;
    for (const [re, label] of PADDING_PATTERNS) {
      if (re.test(line)) out.push({ line: i + 1, kind: 'table-padding', message: `表のコードスパンの崩れ（${label}）` });
    }
  });
  return out;
}

function checkLinks(file, lines, fence, exists) {
  const out = [];
  const dir = path.dirname(file);
  lines.forEach((line, i) => {
    if (fence[i]) return;
    for (const m of stripCodeSpans(line).matchAll(/\]\(([^)\s]+)\)/g)) {
      const target = m[1];
      // <…> で囲んだリンク先は、ひな形のプレースホルダ（例: <相対パス>）なので許す
      if (/^(https?:|mailto:|#)/.test(target) || /^<.*>$/.test(target)) continue;
      let rel;
      try { rel = decodeURIComponent(target.split('#')[0]); } catch { rel = target.split('#')[0]; }
      if (rel && !exists(path.posix.join(dir, rel))) {
        out.push({ line: i + 1, kind: 'link', message: `リンク切れ ${target}` });
      }
    }
  });
  return out;
}

function checkAnchorLinks(file, lines, fence, readText) {
  const out = [];
  const dir = path.dirname(file);
  const cache = new Map();
  const anchors = target => {
    if (!cache.has(target)) {
      const text = readText(target);
      cache.set(target, text === null ? null : anchorsOf(text));
    }
    return cache.get(target);
  };
  lines.forEach((line, i) => {
    if (fence[i]) return;
    for (const m of stripCodeSpans(line).matchAll(/\]\(([^)\s#]*)#([^)\s]+)\)/g)) {
      if (/^https?:/.test(m[1])) continue;
      const target = m[1] ? path.posix.join(dir, decodeURIComponent(m[1])) : file;
      const set = anchors(target);
      if (!set || !/\.md$/.test(target)) continue;
      let anchor;
      try { anchor = decodeURIComponent(m[2]); } catch { anchor = m[2]; }
      if (!set.has(anchor)) out.push({ line: i + 1, kind: 'anchor', message: `アンカー切れ ${m[1]}#${anchor}` });
    }
  });
  return out;
}

function collectDdDefinitions(lines, into) {
  lines.forEach(line => {
    for (const re of DD_DEFINITIONS) {
      const m = line.match(re);
      if (m) into.add(m[1]);
    }
  });
}

function checkDdIds(file, lines, defined, allowOld) {
  const out = [];
  lines.forEach((line, i) => {
    const add = message => out.push({ line: i + 1, kind: 'dd-id', message });
    if (!allowOld && OLD_DD.test(line)) add(`旧い略号の DD: ${line.match(OLD_DD)[0]}`);
    for (const m of line.matchAll(DD_FULL)) {
      if (!defined.has(m[0])) add(`定義のない ID: ${m[0]}`);
    }
    for (const m of line.matchAll(DD_RANGE)) {
      const a = +m[2];
      const b = +m[4];
      if (m[3] === '〜' && b < a) add(`逆転した範囲: ${m[0]}`);
      else if (!defined.has(`DD-${m[1]}-${m[4]}`) && !/DD-/.test(m[0].slice(m[0].indexOf(m[3]) + m[3].length))) {
        add(`省略した番号の先が未定義: ${m[0]}`);
      }
    }
  });
  return out;
}

// ---- 実行 ----

function listFiles() {
  return execFileSync('git', ['-c', 'core.quotepath=false', 'ls-files', '-z', '--cached', '--others', '--exclude-standard'], { cwd: ROOT, encoding: 'utf8' })
    .split('\0')
    .filter(f => f && !SKIP_ALL.test(f) && fs.existsSync(path.join(ROOT, f)));
}

function run(files) {
  const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
  const exists = f => fs.existsSync(path.join(ROOT, f));
  const readText = f => (exists(f) && fs.statSync(path.join(ROOT, f)).isFile() ? read(f) : null);

  const defined = new Set();
  files.filter(f => f.startsWith('doc/3.sw_design_notes/features/') && f.endsWith('.md'))
    .forEach(f => collectDdDefinitions(read(f).split('\n'), defined));

  const problems = [];
  for (const file of files) {
    const isMd = file.endsWith('.md');
    const isIdSource = isMd || /\.(ts|css|cjs|html|json)$/.test(file);
    if (!isIdSource) continue;
    const lines = read(file).split('\n');
    const fence = fenceStates(lines);
    const found = [];
    if (isMd) {
      found.push(
        ...checkTableColumns(lines, fence),
        ...checkTablePadding(lines, fence),
        ...checkLinks(file, lines, fence, exists),
        ...checkAnchorLinks(file, lines, fence, readText)
      );
    }
    const allowOld = OLD_ID_TABLE_FILES.has(file) || OLD_ID_FILE_PATTERNS.some(re => re.test(file));
    found.push(...checkDdIds(file, lines, defined, allowOld));
    found.forEach(p => problems.push({ file, ...p }));
  }
  return { problems, ddCount: defined.size };
}

if (require.main === module) {
  const { problems, ddCount } = run(listFiles());
  problems.forEach(p => console.log(`${p.file}:${p.line}: [${p.kind}] ${p.message}`));
  if (problems.length) {
    console.error(`文書の不備 ${problems.length} 件`);
    process.exit(1);
  }
  console.log(`文書の不備なし（定義済みの DD ${ddCount} 件）`);
}

module.exports = {
  fenceStates,
  stripCodeSpans,
  slug,
  anchorsOf,
  checkTableColumns,
  checkTablePadding,
  checkLinks,
  checkAnchorLinks,
  collectDdDefinitions,
  checkDdIds,
  SKIP_ALL,
  OLD_ID_TABLE_FILES
};
