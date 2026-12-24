// 文書とテストコードの ID（FR・NFR・ARC・DD・TC）のつながりを検査する。検出だけで、ファイルは書き換えない。
// 使い方: node tools/check-traceability.cjs [--gaps] [--strict[=<種類>,<種類>...]]
//   （何も付けない: 構造上の誤りだけを数えて、あれば終了コード 1。つながりの欠けは件数だけ表示する）
//   --gaps    つながりの欠けを一覧で表示する
//   --strict  つながりの欠けがあっても終了コード 1 にする。種類を指定すると（例: --strict=tc-no-impl,arc-no-dd）、
//             その種類の欠けだけを終了コード 1 の対象にし、一覧も表示する
// 構造上の誤り（終了コード 1 にする）:
//   undefined-ref      定義のない ID の参照（範囲の両端を含む。「DD-X-001・002・003」の 3 つめ以降の番号も見る）
//   duplicate-def      同じ ID の二重定義（同じ書き方（表の行・見出し・箇条書き）で 2 回以上）
//   reversed-range     逆転した範囲（A〜B で B が A より小さい）
//   tests-tc-undefined tests/ にあって、テスト仕様にない TC
// つながりの欠け（既定では終了コード 0。lint へ入れるかどうかは別に決める）:
//   no-tc      FR・NFR・DD が、どの TC の行からも参照されていない
//   arc-no-dd  ARC が、どの詳細設計（doc/3.sw_design_notes/features/）からも参照されていない
//   tc-no-impl 確認方法が「自動」の TC が、tests/ のどこにも書かれていない（TC の ID の文字列で調べる）
// 確認方法が「自動」でない TC（手動・目視・保留）は、tests/ との突き合わせから外す。
// 除外するファイルは tools/doc-id-refs.cjs の一覧（DD-DELIVERY-021）。欠けの検査から外す ID は ARC_NO_DD_EXCLUDE（DD-DELIVERY-023）。
'use strict';

const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { DOMAIN_RE, SKIP_ALL, parseRefs, isReversed, expandRef, endpoints } = require('./doc-id-refs.cjs');
const { fenceStates } = require('./check-doc-quality.cjs');

const ROOT = path.join(__dirname, '..');

const ID_SRC = `(?:(?:FR|ARC|DD|TC)-(?:${DOMAIN_RE})-\\d{3}|NFR-\\d{3})`;
// 定義の書き方: 表の行の 1 列め、見出し、「- **ID（」の箇条書き
const DEF_FORMS = [
  ['row', new RegExp(`^\\|\\s*\`?(${ID_SRC})\`?\\s*\\|`)],
  ['heading', new RegExp(`^#{2,4}\\s+\`?(${ID_SRC})\`?(?!\\d)`)],
  ['bullet', new RegExp(`^- \\*\\*\`?(${ID_SRC})\`?（`)]
];
const typeOf = id => (id.startsWith('NFR-') ? 'NFR' : id.split('-')[0]);

// ID の種類ごとの、定義を書く場所。置き場所の外に同じ書き方の行があっても、定義とは見なさない（参照として扱う）
const isSrs = f => f.startsWith('doc/1.SRS') && f.endsWith('.md');
const DEF_SOURCE = {
  FR: isSrs,
  NFR: isSrs,
  ARC: f => f === 'doc/2.ARCHITECTURE.md',
  DD: f => f.startsWith('doc/3.sw_design_notes/features/') && f.endsWith('.md'),
  TC: f => f.startsWith('doc/4.test_spec/') && f.endsWith('.md') && !/tc-id-migration\.md$/.test(f)
};
const isTestSpec = f => DEF_SOURCE.TC(f);
const isDesignNote = f => DEF_SOURCE.DD(f);
const isTestCode = f => (f.startsWith('tests/') && f.endsWith('.cjs')) || /^tools\/check-.*\.cjs$/.test(f);
const REF_FILE = /\.(md|ts|css|cjs|html|json|yml)$/;

// arc-no-dd の検査から外す ARC。PERFORMANCE（横断）は性能の予算と計測の運用の設計で、詳細設計の文書を持たない
// （性能の判断は ARC と、要求の判定基準 doc/1.SRS.md 5.1、テスト doc/4.test_spec/performance.md に置く）。理由は DD-DELIVERY-023
const ARC_NO_DD_EXCLUDE = /^ARC-PERFORMANCE-/;

const GAP_KINDS = ['no-tc', 'arc-no-dd', 'tc-no-impl'];

// --strict の指定を読む。戻り値: null（指定なし）／ Set（終了コード 1 の対象にする欠けの種類）。知らない種類は例外
function parseStrict(argv) {
  const arg = argv.find(a => a === '--strict' || a.startsWith('--strict='));
  if (!arg) return null;
  if (arg === '--strict') return new Set(GAP_KINDS);
  const kinds = arg.slice('--strict='.length).split(',').map(s => s.trim()).filter(Boolean);
  const unknown = kinds.filter(k => !GAP_KINDS.includes(k));
  if (!kinds.length || unknown.length) {
    throw new Error(`--strict の種類が不正です: ${unknown.join(', ') || '（空）'}（使える種類: ${GAP_KINDS.join(', ')}）`);
  }
  return new Set(kinds);
}

const splitCells = line => line.split(/(?<!\\)\|/).slice(1, -1).map(c => c.trim());

// テスト仕様の廃止・置き換え表（「廃止した ID」等で始まる表）の行番号と廃止 TC ID を収集する
function parseRetiredTcLines(lines, fence) {
  const retiredLines = new Set();
  const retiredIds = new Map(); // id -> { line }
  let inRetiredTable = false;
  const tcCellRe = new RegExp(`^\`?(TC-(?:${DOMAIN_RE})-\\d{3})\`?$`);
  lines.forEach((line, i) => {
    if (fence[i] || !line.startsWith('|')) { inRetiredTable = false; return; }
    const cells = splitCells(line);
    if (/^廃止/.test(cells[0] || '')) {
      inRetiredTable = true;
      retiredLines.add(i);
      return;
    }
    if (!inRetiredTable) return;
    retiredLines.add(i);
    const m = (cells[0] || '').match(tcCellRe);
    if (m && !retiredIds.has(m[1])) {
      retiredIds.set(m[1], { line: i + 1 });
    }
  });
  return { retiredLines, retiredIds };
}

// テスト仕様の TC の行（ID・確認方法・行の本文）。確認方法の列は、表の見出し（ID の列がある行）から探す
function parseTcRows(lines, fence) {
  const { retiredLines } = parseRetiredTcLines(lines, fence);
  const rows = [];
  let header = null;
  lines.forEach((line, i) => {
    if (fence[i] || !line.startsWith('|') || retiredLines.has(i)) { header = null; return; }
    const cells = splitCells(line);
    if (cells[0] === 'ID') { header = cells; return; }
    const m = (cells[0] || '').match(new RegExp(`^\`?(TC-(?:${DOMAIN_RE})-\\d{3})\`?$`));
    if (!m) return;
    const methodIndex = header ? header.indexOf('確認方法') : -1;
    rows.push({
      id: m[1],
      line: i + 1,
      method: methodIndex >= 0 ? (cells[methodIndex] || '') : null,
      text: cells.slice(1).join(' | ')
    });
  });
  return rows;
}

// 確認方法が自動か。表に確認方法の列がない TC は、自動として扱う
const isAutomated = method => method === null || /^自動/.test(method);

/**
 * files: { path, text } の配列。除外（SKIP_ALL）は、ここで外す。
 * 戻り値: { errors, gaps, stats }。errors・gaps は { file, line, kind, message } の配列
 */
function analyze(files) {
  const targets = files.filter(f => !SKIP_ALL.test(f.path)).map(f => {
    const lines = f.text.split('\n');
    const fence = fenceStates(lines);
    const retired = isTestSpec(f.path) ? parseRetiredTcLines(lines, fence) : { retiredLines: new Set(), retiredIds: new Map() };
    return { path: f.path, lines, fence, retiredLines: retired.retiredLines, retiredIds: retired.retiredIds };
  });

  // 1. 定義および廃止 TC ID
  const defs = new Map(); // id -> [{ file, line, form }]
  const retiredTcs = new Map(); // id -> { file, line }
  for (const f of targets) {
    if (!f.path.endsWith('.md')) continue;
    for (const [id, loc] of f.retiredIds) {
      if (!retiredTcs.has(id)) retiredTcs.set(id, { file: f.path, line: loc.line });
    }
    f.lines.forEach((line, i) => {
      if (f.fence[i] || f.retiredLines.has(i)) return;
      for (const [form, re] of DEF_FORMS) {
        const m = line.match(re);
        if (!m || !DEF_SOURCE[typeOf(m[1])](f.path)) continue;
        if (!defs.has(m[1])) defs.set(m[1], []);
        defs.get(m[1]).push({ file: f.path, line: i + 1, form });
      }
    });
  }
  const defined = new Set(defs.keys());

  const errors = [];
  const error = (file, line, kind, message) => errors.push({ file, line, kind, message });

  // 廃止 TC ID の再利用チェック
  for (const [id, retLoc] of retiredTcs) {
    if (defs.has(id)) {
      const p = defs.get(id)[0];
      error(p.file, p.line, 'retired-id-reused', `廃止済み TC ID の再利用: ${id}（廃止記録 ${retLoc.file}:${retLoc.line}）`);
    }
  }

  // 二重定義。要求（FR）の概要の表は SRS 本体と feature の両方に、DD の一覧は目次と個別の文書の両方に、同じ ID の行を置く
  // 設計なので、表の行は「同じファイルで 2 回以上」か「3 つ以上のファイル」のときだけ二重と見なす。
  // 見出し・箇条書きは詳細の定義なので、場所を問わず 2 回以上で二重とする
  for (const [id, places] of defs) {
    const report = (p, first) => error(p.file, p.line, 'duplicate-def', `二重定義: ${id}（最初の定義 ${first.file}:${first.line}）`);
    for (const form of ['heading', 'bullet']) {
      places.filter(p => p.form === form).slice(1).forEach(p => report(p, places.find(q => q.form === form)));
    }
    const rows = places.filter(p => p.form === 'row');
    const seenInFile = new Map();
    for (const p of rows) {
      if (seenInFile.has(p.file)) report(p, seenInFile.get(p.file));
      else seenInFile.set(p.file, p);
    }
    const rowFiles = [...seenInFile.values()];
    if (rowFiles.length >= 3) report(rowFiles[2], rowFiles[0]);
  }

  // 2. TC の行（確認方法・本文）
  const tcRows = new Map(); // id -> { id, line, file, method, text }
  for (const f of targets) {
    if (!isTestSpec(f.path)) continue;
    for (const row of parseTcRows(f.lines, f.fence)) {
      if (!tcRows.has(row.id)) tcRows.set(row.id, { ...row, file: f.path });
    }
  }

  // 3. 参照（未定義・逆転）と、つながりの集計
  const referencedByTc = new Set();
  const arcReferencedByDd = new Set();
  const tcInTests = new Set();
  // 検査から外したテストコード（検出させる不備の例を含む単体テスト）も、TC の実装としては数える。誤りの検査はしない
  for (const f of files.filter(x => SKIP_ALL.test(x.path) && isTestCode(x.path))) {
    for (const ref of f.text.split('\n').flatMap(parseRefs)) {
      if (ref.type === 'TC' && !isReversed(ref)) expandRef(ref, defined).forEach(id => tcInTests.add(id));
    }
  }
  for (const f of targets) {
    if (!REF_FILE.test(f.path)) continue;
    const inTests = isTestCode(f.path);
    f.lines.forEach((line, i) => {
      const inRetiredRow = f.retiredLines.has(i);
      for (const ref of parseRefs(line)) {
        if (isReversed(ref)) {
          error(f.path, i + 1, 'reversed-range', `逆転した範囲: ${ref.raw}`);
          continue;
        }
        for (const id of endpoints(ref)) {
          if (defined.has(id)) continue;
          if (inRetiredRow && retiredTcs.has(id)) continue;
          if (inTests && ref.type === 'TC') error(f.path, i + 1, 'tests-tc-undefined', `tests/ にあって仕様にない TC: ${id}`);
          else error(f.path, i + 1, 'undefined-ref', `定義のない ID: ${id}`);
        }
        const ids = expandRef(ref, defined);
        if (inTests && ref.type === 'TC') ids.forEach(id => tcInTests.add(id));
        if (isDesignNote(f.path) && ref.type === 'ARC') ids.forEach(id => arcReferencedByDd.add(id));
      }
    });
  }
  for (const row of tcRows.values()) {
    for (const ref of parseRefs(row.text)) {
      if (!isReversed(ref)) expandRef(ref, defined).forEach(id => referencedByTc.add(id));
    }
  }

  // 4. つながりの欠け
  const gaps = [];
  const gap = (id, kind, message) => {
    const at = defs.get(id)[0];
    gaps.push({ file: at.file, line: at.line, kind, message: `${message}: ${id}` });
  };
  for (const id of [...defined].sort()) {
    const type = typeOf(id);
    if ((type === 'FR' || type === 'NFR' || type === 'DD') && !referencedByTc.has(id)) {
      gap(id, 'no-tc', 'どの TC からも参照されていない');
    }
    if (type === 'ARC' && !ARC_NO_DD_EXCLUDE.test(id) && !arcReferencedByDd.has(id)) gap(id, 'arc-no-dd', 'どの詳細設計からも参照されていない');
    if (type === 'TC') {
      const row = tcRows.get(id);
      if (row && isAutomated(row.method) && !tcInTests.has(id)) {
        gap(id, 'tc-no-impl', `確認方法が自動（${row.method === null ? '列なし' : row.method.slice(0, 20)}）だが tests/ に書かれていない`);
      }
    }
  }

  const count = type => [...defined].filter(id => typeOf(id) === type).length;
  const stats = {
    FR: count('FR'), NFR: count('NFR'), ARC: count('ARC'), DD: count('DD'), TC: count('TC'),
    automatedTc: [...tcRows.values()].filter(r => isAutomated(r.method)).length,
    methodUnknown: [...tcRows.values()].filter(r => r.method === null).length
  };
  return { errors, gaps, stats };
}

// ---- 実行 ----

function loadFiles() {
  return execFileSync('git', ['-c', 'core.quotepath=false', 'ls-files', '-z', '--cached', '--others', '--exclude-standard'], { cwd: ROOT, encoding: 'utf8' })
    .split('\0')
    .filter(f => f && REF_FILE.test(f) && fs.existsSync(path.join(ROOT, f)))
    .map(f => ({ path: f, text: fs.readFileSync(path.join(ROOT, f), 'utf8') }));
}

function main(argv) {
  let strict;
  try {
    strict = parseStrict(argv);
  } catch (e) {
    console.error(e.message);
    process.exit(2);
  }
  const { errors, gaps, stats } = analyze(loadFiles());
  const print = p => console.log(`${p.file}:${p.line}: [${p.kind}] ${p.message}`);
  errors.forEach(print);

  const failing = strict ? gaps.filter(g => strict.has(g.kind)) : [];
  const byKind = gaps.reduce((acc, g) => ({ ...acc, [g.kind]: (acc[g.kind] || 0) + 1 }), {});
  const summary = Object.entries(byKind).map(([k, n]) => `${k} ${n}`).join('、') || 'なし';
  // 一覧は、--gaps のときは全部、--strict のときは終了コード 1 の対象の分
  (argv.includes('--gaps') ? gaps : failing).forEach(print);
  console.log(
    `ID: FR ${stats.FR}・NFR ${stats.NFR}・ARC ${stats.ARC}・DD ${stats.DD}・TC ${stats.TC}`
    + `（自動 ${stats.automatedTc}、確認方法の列なし ${stats.methodUnknown}）`
  );
  console.log(`つながりの欠け: ${summary}${argv.includes('--gaps') ? '' : '（一覧は --gaps）'}`);
  if (errors.length || failing.length) {
    console.error(`ID のつながりの不備 ${errors.length + failing.length} 件`);
    process.exit(1);
  }
  console.log(strict ? `構造上の誤りなし・指定した種類（${[...strict].join(', ')}）の欠けなし` : '構造上の誤りなし');
}

if (require.main === module) main(process.argv.slice(2));

module.exports = { analyze, parseTcRows, isAutomated, splitCells, parseStrict, GAP_KINDS };
