// 画面レイアウト確認用サンプル（public/samples/layout_check*.md と images/layout-check/*.svg）を生成する。
// 見出しの種類（H2〜H5）・本文の文字数（100〜1600）・埋め込み画像の横幅（100〜800px）とアスペクト比の組み合わせと繰り返しで、
// Visualモードの各誌面（スライド 16:10・A4 縦 1 段 / 2 段・A4 横 2 段）に無駄な余白ができないかを目で確かめるためのもの。
// メニューのサンプル一覧（build-samples-data.cjs）には載せない。
// 使い方: node tools/build-layout-check-samples.cjs
const fs = require('fs');
const path = require('path');

const SAMPLES_DIR = path.resolve(__dirname, '..', 'public', 'samples');
const IMG_DIR = path.join(SAMPLES_DIR, 'images', 'layout-check');

const WIDTHS = [100, 200, 400, 800];
const RATIOS = [
  { id: '1x1', w: 1, h: 1, label: '1:1' },
  { id: '1x2', w: 1, h: 2, label: '1:2' },
  { id: '2x1', w: 2, h: 1, label: '2:1' },
  { id: '1x3', w: 1, h: 3, label: '1:3' },
  { id: '3x1', w: 3, h: 1, label: '3:1' },
  { id: '16x10', w: 16, h: 10, label: '16:10' },
  { id: '4x3', w: 4, h: 3, label: '4:3' }
];
const LENGTHS = [100, 200, 400, 800, 1600];

// 画像: 比率どおりの固有の大きさ（長辺 1200）を持つ SVG。比率の文字と対角線で、拡縮や切れを見分けやすくする
function buildSvg(r) {
  const unit = 1200 / Math.max(r.w, r.h);
  const W = Math.round(r.w * unit);
  const H = Math.round(r.h * unit);
  const fs1 = Math.round(Math.min(W, H) * 0.28);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <rect width="${W}" height="${H}" fill="#E0F2FE"/>
  <rect x="6" y="6" width="${W - 12}" height="${H - 12}" fill="none" stroke="#0284C7" stroke-width="12"/>
  <path d="M0 0L${W} ${H}M${W} 0L0 ${H}" stroke="#7DD3FC" stroke-width="6"/>
  <text x="${W / 2}" y="${H / 2}" font-family="sans-serif" font-size="${fs1}" font-weight="700" fill="#075985" text-anchor="middle" dominant-baseline="central">${r.label}</text>
</svg>
`;
}

// 本文: 文の並びを決まった順に繰り返し、ちょうど n 文字（改行を除く）にして末尾を句点で閉じる
const SENTENCES = [
  'この段落はレイアウト確認用の本文です。',
  '誌面の下端に無駄な余白が残らないかを確かめます。',
  '見出しと本文と画像の組み合わせを少しずつ変えています。',
  '文字数が増えると続きのページへ送られる位置が変わります。',
  '二段組みでは左右の段の高さがそろうかを見てください。',
  '画像の横幅と縦横比によって、残りの高さの使い方が変わります。',
  '小見出しだけがページの下に取り残されていないかも確かめます。',
  'スライドでは投影したときの読みやすさを優先します。',
  '冊子では紙面を無駄なく使い、読み進めやすい流れを保ちます。',
  '同じ文章を繰り返していますが、意味より長さを確かめるためのものです。'
];
let sentenceCursor = 0;
function body(n) {
  let s = '';
  while (s.length < n) {
    s += SENTENCES[sentenceCursor % SENTENCES.length];
    sentenceCursor++;
  }
  s = s.slice(0, n - 1);
  if (s.endsWith('。')) s = s.slice(0, -1) + 'す';
  return s + '。';
}
// 400 字を超える本文は 400 字ごとの段落に分ける（実際の文書に近い段落の長さにする）
function paragraphs(n) {
  const out = [];
  let rest = n;
  while (rest > 0) {
    const len = Math.min(400, rest);
    out.push(body(len));
    rest -= len;
  }
  return out.join('\n\n');
}
function img(ratio, width) {
  const r = RATIOS.find(x => x.id === ratio);
  return `<img src="images/layout-check/${r.id}.svg" width="${width}" alt="${r.label} ${width}px">`;
}

let counter = 0;
const id = () => `P${String(++counter).padStart(3, '0')}`;

function front(title, description) {
  return `---\ntitle: ${title}\ndescription: ${description}\nauthor: Lucivo\ntags: [レイアウト確認]\n---\n\n# ${title}\n\n${description}。章の題の先頭の P 番号でパターンを指します。`;
}

// --- 1. 見出しの種類 × 本文の文字数、見出しの繰り返し（文字のみ） ---
function file1() {
  const parts = [front('レイアウト確認 1: 見出しと本文の長さ', '見出しの種類（H2〜H5）と本文の文字数（100〜1600）の組み合わせ、見出しの繰り返しで、ページの余白を確かめる')];
  for (const n of LENGTHS) parts.push(`## ${id()} H2 のみ / 本文 ${n}\n\n${paragraphs(n)}`);
  for (const n of LENGTHS) parts.push(`## ${id()} H2+H3 / 本文 ${n}\n\n### 小見出し H3\n\n${paragraphs(n)}`);
  for (const n of LENGTHS) parts.push(`## ${id()} H2+H3+H4 / 本文 ${n}\n\n### 小見出し H3\n\n#### 小見出し H4\n\n${paragraphs(n)}`);
  for (const n of LENGTHS) {
    const q = Math.max(50, Math.round(n / 4));
    parts.push(`## ${id()} H2〜H5 を順に / 本文 ${n}\n\n${paragraphs(q)}\n\n### 小見出し H3\n\n${paragraphs(q)}\n\n#### 小見出し H4\n\n${paragraphs(q)}\n\n##### 小見出し H5\n\n${paragraphs(q)}`);
  }
  const reps = [
    { h: 3, count: 3, n: 200 },
    { h: 3, count: 4, n: 400 },
    { h: 3, count: 6, n: 100 },
    { h: 4, count: 5, n: 200 },
    { h: 5, count: 8, n: 100 },
    { h: 3, count: 3, n: 800 }
  ];
  for (const r of reps) {
    const hashes = '#'.repeat(r.h);
    const secs = Array.from({ length: r.count }, (_, i) => `${hashes} H${r.h} の繰り返し ${i + 1}\n\n${paragraphs(r.n)}`);
    parts.push(`## ${id()} H${r.h}×${r.count} / 各本文 ${r.n}\n\n${secs.join('\n\n')}`);
  }
  // 入れ子の繰り返し（H3 の下に H4 が 2 つ）
  const nested = [1, 2, 3].map(i => `### H3 の節 ${i}\n\n${paragraphs(100)}\n\n#### H4 の項 ${i}-1\n\n${paragraphs(200)}\n\n#### H4 の項 ${i}-2\n\n${paragraphs(200)}`);
  parts.push(`## ${id()} H3>H4×2 の入れ子×3\n\n${nested.join('\n\n')}`);
  // 見出しだけが続く（本文なし）
  parts.push(`## ${id()} 見出しが連続（本文なし）\n\n### H3 の見出し\n\n#### H4 の見出し\n\n##### H5 の見出し\n\n### 次の H3\n\n${paragraphs(100)}`);
  return parts.join('\n\n') + '\n';
}

// --- 2. 画像の横幅 × アスペクト比（本文 200 字の後に画像 1 枚） ---
function file2() {
  const parts = [front('レイアウト確認 2: 画像の横幅と縦横比', '埋め込み画像の横幅（100・200・400・800px）とアスペクト比（1:1・1:2・2:1・1:3・3:1・16:10・4:3）の全組み合わせで、ページの余白を確かめる')];
  for (const r of RATIOS) {
    for (const w of WIDTHS) {
      parts.push(`## ${id()} 画像 ${r.label} / ${w}px\n\n${body(200)}\n\n${img(r.id, w)}`);
    }
  }
  return parts.join('\n\n') + '\n';
}

// --- 3. 画像 × 本文の長さ × 見出し × 画像の位置 ---
function file3() {
  const parts = [front('レイアウト確認 3: 画像と本文と見出しの組み合わせ', '画像の位置（本文の前・後・間）・本文の文字数・小見出しの種類を変え、画像の前後で余白ができないかを確かめる')];
  const combos = [
    { r: '16x10', w: 800, n: 100, pos: 'before' },
    { r: '16x10', w: 800, n: 800, pos: 'after' },
    { r: '16x10', w: 800, n: 1600, pos: 'middle' },
    { r: '4x3', w: 400, n: 400, pos: 'before' },
    { r: '4x3', w: 400, n: 1600, pos: 'after' },
    { r: '1x2', w: 400, n: 400, pos: 'after' },
    { r: '1x2', w: 400, n: 1600, pos: 'middle' },
    { r: '1x3', w: 200, n: 800, pos: 'after' },
    { r: '1x3', w: 400, n: 800, pos: 'middle' },
    { r: '1x3', w: 800, n: 200, pos: 'after' },
    { r: '3x1', w: 800, n: 1600, pos: 'middle' },
    { r: '2x1', w: 800, n: 800, pos: 'middle' },
    { r: '1x1', w: 800, n: 400, pos: 'after' },
    { r: '1x1', w: 200, n: 1600, pos: 'middle' }
  ];
  for (const c of combos) {
    const label = { before: '画像→本文', after: '本文→画像', middle: '本文→画像→本文' }[c.pos];
    const r = RATIOS.find(x => x.id === c.r);
    let content;
    if (c.pos === 'before') content = `${img(c.r, c.w)}\n\n${paragraphs(c.n)}`;
    else if (c.pos === 'after') content = `${paragraphs(c.n)}\n\n${img(c.r, c.w)}`;
    else content = `${paragraphs(Math.round(c.n / 2))}\n\n${img(c.r, c.w)}\n\n${paragraphs(Math.round(c.n / 2))}`;
    parts.push(`## ${id()} ${label} / ${r.label} ${c.w}px / 本文 ${c.n}\n\n${content}`);
  }
  // 小見出しの直後に画像
  const hs = [
    { h: 3, r: '16x10', w: 800, n: 400 },
    { h: 4, r: '4x3', w: 400, n: 800 },
    { h: 5, r: '1x2', w: 200, n: 400 },
    { h: 3, r: '1x3', w: 400, n: 1600 },
    { h: 4, r: '3x1', w: 800, n: 200 }
  ];
  for (const c of hs) {
    const r = RATIOS.find(x => x.id === c.r);
    const hashes = '#'.repeat(c.h);
    parts.push(`## ${id()} H${c.h} の直後に画像 / ${r.label} ${c.w}px / 本文 ${c.n}\n\n${paragraphs(Math.round(c.n / 2))}\n\n${hashes} 図の小見出し H${c.h}\n\n${img(c.r, c.w)}\n\n${paragraphs(Math.round(c.n / 2))}`);
  }
  // 画像のみの章
  for (const c of [{ r: '16x10', w: 800 }, { r: '1x3', w: 800 }, { r: '1x1', w: 400 }]) {
    const r = RATIOS.find(x => x.id === c.r);
    parts.push(`## ${id()} 画像のみ / ${r.label} ${c.w}px\n\n${img(c.r, c.w)}`);
  }
  // Markdown 記法の画像（幅指定なし）
  for (const c of [{ r: '16x10', n: 200 }, { r: '1x2', n: 400 }, { r: '3x1', n: 800 }]) {
    const r = RATIOS.find(x => x.id === c.r);
    parts.push(`## ${id()} Markdown 記法の画像 / ${r.label} / 本文 ${c.n}\n\n${paragraphs(c.n)}\n\n![${r.label} の画像](images/layout-check/${r.id}.svg)`);
  }
  return parts.join('\n\n') + '\n';
}

// --- 4. 繰り返しパターン（複数画像・節ごとの画像・混在） ---
function file4() {
  const parts = [front('レイアウト確認 4: 繰り返しパターン', '画像の連続、小見出しと画像と本文の繰り返し、大小の混在など、繰り返しの多い章でページの余白を確かめる')];
  const runs = [
    { r: '1x1', w: 200, count: 4 },
    { r: '1x1', w: 400, count: 3 },
    { r: '16x10', w: 400, count: 4 },
    { r: '16x10', w: 800, count: 3 },
    { r: '3x1', w: 800, count: 4 },
    { r: '1x3', w: 200, count: 3 },
    { r: '1x2', w: 400, count: 3 },
    { r: '4x3', w: 100, count: 6 }
  ];
  for (const c of runs) {
    const r = RATIOS.find(x => x.id === c.r);
    const imgs = Array.from({ length: c.count }, () => img(c.r, c.w)).join('\n\n');
    parts.push(`## ${id()} 画像の連続 ${r.label} ${c.w}px ×${c.count}\n\n${body(100)}\n\n${imgs}`);
  }
  const secs = [
    { h: 3, r: '16x10', w: 400, n: 200, count: 3 },
    { h: 3, r: '4x3', w: 800, n: 400, count: 3 },
    { h: 3, r: '1x1', w: 200, n: 400, count: 4 },
    { h: 4, r: '2x1', w: 400, n: 100, count: 5 },
    { h: 4, r: '1x2', w: 200, n: 200, count: 4 },
    { h: 5, r: '3x1', w: 400, n: 100, count: 6 },
    { h: 3, r: '1x3', w: 400, n: 800, count: 2 }
  ];
  for (const c of secs) {
    const r = RATIOS.find(x => x.id === c.r);
    const hashes = '#'.repeat(c.h);
    const s = Array.from({ length: c.count }, (_, i) => `${hashes} H${c.h} の節 ${i + 1}\n\n${paragraphs(c.n)}\n\n${img(c.r, c.w)}`).join('\n\n');
    parts.push(`## ${id()} (H${c.h}+本文 ${c.n}+画像 ${r.label} ${c.w}px)×${c.count}\n\n${s}`);
  }
  // 大小・比率の混在
  const mixes = [
    ['1x1:100', '16x10:800', '1x3:200', '3x1:400'],
    ['1x2:400', '2x1:400', '4x3:400'],
    ['16x10:800', '1x1:200', '16x10:800', '1x1:200'],
    ['1x3:800', '3x1:800']
  ];
  for (const m of mixes) {
    const items = m.map((s, i) => {
      const [rid, w] = s.split(':');
      return `${body(i % 2 ? 400 : 100)}\n\n${img(rid, Number(w))}`;
    }).join('\n\n');
    const label = m.map(s => { const [rid, w] = s.split(':'); return `${RATIOS.find(x => x.id === rid).label}/${w}`; }).join('・');
    parts.push(`## ${id()} 混在 ${label}\n\n${items}`);
  }
  // 短い章の連続（1 ページに収まる章が続くとき）
  for (const n of [100, 200, 100]) parts.push(`## ${id()} 短い章の連続 / 本文 ${n}\n\n${body(n)}`);
  // 長い章（続きページが複数）
  parts.push(`## ${id()} 長い章 H3×4（本文 1600+画像） \n\n${[1, 2, 3, 4].map(i => `### H3 の節 ${i}\n\n${paragraphs(1600)}\n\n${img(i % 2 ? '16x10' : '1x2', 400)}`).join('\n\n')}`);
  return parts.join('\n\n') + '\n';
}

fs.mkdirSync(IMG_DIR, { recursive: true });
for (const r of RATIOS) fs.writeFileSync(path.join(IMG_DIR, `${r.id}.svg`), buildSvg(r));
const files = [file1, file2, file3, file4];
files.forEach((fn, i) => {
  const name = `layout_check${i + 1}.md`;
  const before = counter;
  fs.writeFileSync(path.join(SAMPLES_DIR, name), fn());
  console.log(`wrote public/samples/${name} (${counter - before} patterns)`);
});
console.log(`total ${counter} patterns`);
