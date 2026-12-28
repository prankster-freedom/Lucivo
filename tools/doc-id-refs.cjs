// 文書の ID（FR・NFR・ARC・DD・TC）の参照を、行から集める部品と、検査ツールで共通の除外の一覧。
// 使うツール: tools/check-doc-quality.cjs、tools/check-traceability.cjs
// 背景: 「DD-X-001・002・003」のように番号を省略した書き方の、3 つめ以降の番号も参照として集めるため、
// 2 つのツールで同じ部品を使う（別々に正規表現を持つと、片方だけ直し忘れる）。
// 除外の一覧と理由は DD-DELIVERY-021（doc/3.sw_design_notes/features/delivery.md）に書く。
'use strict';

const DOMAINS = [
  'WORKSPACE', 'FILEIO', 'MARKDOWN', 'MERMAID', 'STRUCTURIZR', 'PLANTUML', 'PDF2MD', 'VISUAL', 'STAGE', 'PRESENTMODE', 'I18N', 'DIFF',
  'DELIVERY', 'PERFORMANCE'
];
const DOMAIN_RE = DOMAINS.join('|');

// 検査の対象に含めないファイル。履歴・素材・テスト用の入力で、意図して不整合や旧い記述を含む。
// tests/check-doc-quality.test.cjs・tests/check-traceability.test.cjs は、検出させる不備の例を意図して含む
const SKIP_ALL = /^(tests\/check-doc-quality\.test\.cjs$|tests\/check-traceability\.test\.cjs$|doc\/6\.change_request\/|doc\/0\.DTP\/assets\/|public\/samples\/|public\/vendor\/|tests\/fixtures\/|node_modules\/)/;

// 旧 ID と新 ID の対応表。旧 ID を書くのが意図どおりなので、旧い略号の検査から外す
// （doc/1.SRS.md と doc/2.ARCHITECTURE.md は付録 A、dd-id-migration.md と tc-id-migration.md と詳細設計の目次は移行表）
const OLD_ID_TABLE_FILES = new Set([
  'doc/1.SRS.md',
  'doc/2.ARCHITECTURE.md',
  'doc/3.sw_design_notes/README.md',
  'doc/3.sw_design_notes/dd-id-migration.md',
  'doc/4.test_spec/tc-id-migration.md'
]);
// SRS の feature の「旧 ID」の列を持つ表
const OLD_ID_FILE_PATTERNS = [/^doc\/1\.SRS\/features\//];

const isOldIdAllowed = file => OLD_ID_TABLE_FILES.has(file) || OLD_ID_FILE_PATTERNS.some(re => re.test(file));

const makeId = (type, domain, number) => (type === 'NFR' ? `NFR-${number}` : `${type}-${domain}-${number}`);

// 先頭の ID（FR・ARC・DD・TC は領域つき、NFR は領域なし）
const LEAD = new RegExp(`\\b(?:(FR|ARC|DD|TC)-(${DOMAIN_RE})-(\\d{3})|(NFR)-(\\d{3}))(?!\\d)`, 'g');
// 続きの番号: 区切り（〜 ・ 、 , ，）のあとの、同じ種類・同じ領域の ID か、3 桁の番号だけ
const CONTINUATION = new RegExp(
  `\`?(〜|・|、|,\\s?|，)\`?(?:(?:(FR|ARC|DD|TC)-(${DOMAIN_RE})-|(NFR)-)?(\\d{3}))(?!\\d)`,
  'y'
);

/**
 * 1 行から ID の参照を集める。
 * 戻り値: { type, domain, from, to, first, raw } の配列。
 *   from・to は 3 桁の番号の文字列。範囲（A〜B）は to が B、それ以外は to が from と同じ。
 *   first は、行の中で先頭に書かれた ID（false は「・002」のように番号だけ省略した続き）。
 */
function parseRefs(line) {
  const out = [];
  LEAD.lastIndex = 0;
  let m;
  while ((m = LEAD.exec(line)) !== null) {
    const type = m[1] || m[4];
    const domain = m[2] || '';
    const lead = { type, domain, from: m[3] || m[5], first: true, raw: m[0] };
    lead.to = lead.from;
    out.push(lead);
    let pos = LEAD.lastIndex;
    for (;;) {
      CONTINUATION.lastIndex = pos;
      const c = CONTINUATION.exec(line);
      if (!c) break;
      const cType = c[2] || c[4];
      const cDomain = c[3] || '';
      if (cType && (cType !== type || cDomain !== domain)) break; // 別の種類・領域の ID は、次の先頭として拾う
      const number = c[5];
      if (c[1] === '〜') {
        const last = out[out.length - 1];
        last.to = number;
        last.raw += c[0];
      } else {
        out.push({ type, domain, from: number, to: number, first: false, raw: c[0] });
      }
      pos = CONTINUATION.lastIndex;
    }
    LEAD.lastIndex = pos;
  }
  return out;
}

const isReversed = ref => +ref.to < +ref.from;

/**
 * 参照が指す、定義済みの ID の一覧。範囲は、両端の間にある定義済みの ID（歯抜けの番号は定義済みのものだけ）。
 * defined は、ID の文字列の Set。
 */
function expandRef(ref, defined) {
  if (ref.from === ref.to) return [makeId(ref.type, ref.domain, ref.from)];
  if (isReversed(ref)) return [];
  const ids = [];
  for (let n = +ref.from; n <= +ref.to; n += 1) {
    const id = makeId(ref.type, ref.domain, String(n).padStart(3, '0'));
    if (defined.has(id)) ids.push(id);
  }
  return ids;
}

// 参照の両端の ID（定義の有無の確認に使う）
const endpoints = ref => [...new Set([makeId(ref.type, ref.domain, ref.from), makeId(ref.type, ref.domain, ref.to)])];

module.exports = {
  DOMAINS,
  DOMAIN_RE,
  SKIP_ALL,
  OLD_ID_TABLE_FILES,
  OLD_ID_FILE_PATTERNS,
  isOldIdAllowed,
  makeId,
  parseRefs,
  isReversed,
  expandRef,
  endpoints
};
