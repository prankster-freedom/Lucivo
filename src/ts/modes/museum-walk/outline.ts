// Visualモードの DOM から、ミュージアム・ウォークで使う文書の構造を読み取る（DD-PRESENTMODE-012）。
// 読むだけで、元の DOM は書き換えない。中身は複製し、id・ボタン・飾りを消してから使う。

export type BlockKind = 'heading' | 'body' | 'bullet' | 'plate' | 'quote' | 'figure' | 'work';

export interface Block {
  kind: BlockKind;
  // パーツに入れる HTML（本体が DOMPurify で無害化した DOM の複製から作る）。小見出しは文字だけ
  html: string;
  // 引用の銘板の見出し（コールアウトは種類の名前、引用は空）
  label?: string;
  // 箇条書きの項目が、どのリストに属するか
  listId?: number;
  // 図の番号（Outline.figures の添字）
  figure?: number;
  // 作品の番号（Outline.works の添字）。html には作品の <img> を入れる（読み込みを待って大きさを測るため）
  work?: number;
  // ページ割りで行の途中から分けた段落・項目の続き（data-pf-split。DD-VISUAL-104）。直前の同じ種類のブロックにつなげる
  joinPrev?: boolean;
}

// ブロックを足す。分けた段落・項目の続きは、直前のブロックにつなげて 1 つに戻す
// keepMark が真なら、つなぐ先のない続きの印を残す（章の続きのページの先頭は、前のページの最後につなぐため）
function pushBlocks(target: Block[], blocks: Block[], keepMark = false) {
  for (const b of blocks) {
    const prev = target[target.length - 1];
    if (b.joinPrev && prev && prev.kind === b.kind) {
      prev.html += b.html;
      continue;
    }
    if (keepMark) {
      target.push(b);
      continue;
    }
    const rest = { ...b };
    delete rest.joinPrev;
    target.push(rest);
  }
}

export interface Chapter { no: string; title: string; blocks: Block[]; }

// 広間に立てる画像の作品（DD-PRESENTMODE-023）。src は文書の <img> の src 属性のまま
export interface Work { src: string; title: string; alt: string; }

export interface Outline {
  title: string;
  sub: string;
  // 最初の h2 より前の部分（表紙の門の後ろの導入）
  intro: Block[];
  chapters: Chapter[];
  figures: SVGSVGElement[];
  works: Work[];
}

// 取り出す要素。取り出した要素の中にある要素は、重ねて取り出さない
const PICK = 'h3, h4, h5, h6, p, li, dl > div, dl > dt, dl > dd, blockquote, .md-alert, [data-stage-index], table, pre';
// 読まない場所
const SKIP_AREA = '.front-matter, .slab-actions';
// 複製から消すもの
const STRIP = 'button, .vs-card-ornament, .md-alert-icon, .md-alert-title, .vs-code-caret';

function cleanClone(el: Element): HTMLElement {
  const copy = el.cloneNode(true) as HTMLElement;
  copy.querySelectorAll(STRIP).forEach(n => n.remove());
  copy.removeAttribute('id');
  copy.querySelectorAll('[id]').forEach(n => n.removeAttribute('id'));
  return copy;
}

function hasContent(el: Element): boolean {
  return !!(el.textContent && el.textContent.trim()) || !!el.querySelector('img, svg, .katex, .lucivo-math');
}

// 段落が作品か（DD-PRESENTMODE-023）。段落の中の画像が 1 枚だけで、その画像に題名（Markdown の ![代替](URL "題名")）があり、
// 画像より前に文字がないとき。画像の後ろの文字（作品の解説など）は rest に返す（広間の先の壁に置く）
function readWork(p: Element): { work: Work; img: string; rest: string } | null {
  if (p.hasAttribute('data-pf-split')) return null;
  const imgs = p.querySelectorAll('img');
  if (imgs.length !== 1) return null;
  const img = imgs[0];
  const title = (img.getAttribute('title') || '').trim();
  const src = img.getAttribute('src') || '';
  if (!title || !src) return null;
  const copy = cleanClone(p);
  const copyImg = copy.querySelector('img') as HTMLImageElement;
  // 画像を包む要素（文字のないリンクなど）ごと外す
  let holder: Element = copyImg;
  while (holder.parentElement && holder.parentElement !== copy && !(holder.parentElement.textContent || '').trim()) holder = holder.parentElement;
  const before = document.createRange();
  before.setStart(copy, 0);
  before.setEndBefore(holder);
  if (before.toString().trim()) return null;
  holder.remove();
  // 画像の後ろの改行（<br>）と空白を除いた残りを、後ろの文字とする
  const isBlank = (n: ChildNode) => (n.nodeType === Node.TEXT_NODE && !(n.textContent || '').trim()) || (n as Element).tagName === 'BR';
  while (copy.firstChild && isBlank(copy.firstChild)) copy.firstChild.remove();
  const rest = hasContent(copy) ? copy.innerHTML : '';
  return { work: { src, title, alt: img.getAttribute('alt') || '' }, img: copyImg.outerHTML, rest };
}

function readBlocks(slab: Element, figures: SVGSVGElement[], works: Work[]): Block[] {
  const blocks: Block[] = [];
  const lists = new Map<Element, number>();
  const picked = Array.from(slab.querySelectorAll(PICK)).filter(el => {
    if (el.closest(SKIP_AREA)) return false;
    // 冊子で追い込んだ章（.is-pf-tucked、ARC-VISUAL-014）の中身は、その章として読む
    if (el.closest('.exhibition-slab') !== slab) return false;
    const outer = el.parentElement?.closest(PICK);
    return !(outer && slab.contains(outer));
  });
  for (const el of picked) {
    const tag = el.tagName;
    if (el.hasAttribute('data-stage-index')) {
      const svg = el.querySelector('svg');
      if (!svg) continue;
      figures.push(svg as SVGSVGElement);
      blocks.push({ kind: 'figure', html: '', figure: figures.length - 1 });
    } else if (/^H[3-6]$/.test(tag)) {
      const text = (el.textContent || '').trim();
      if (text) blocks.push({ kind: 'heading', html: cleanClone(el).innerHTML });
    } else if (tag === 'BLOCKQUOTE' || el.classList.contains('md-alert')) {
      if (!hasContent(el)) continue;
      const label = el.classList.contains('md-alert') ? (el.querySelector('.md-alert-title')?.textContent || '').trim() : '';
      blocks.push({ kind: 'quote', html: cleanClone(el).innerHTML, label });
    } else if (tag === 'TABLE' || tag === 'PRE') {
      blocks.push({ kind: 'plate', html: cleanClone(el).outerHTML });
    } else if (tag === 'LI' || el.parentElement?.tagName === 'DL') {
      if (!hasContent(el)) continue;
      const list = el.parentElement as Element;
      if (!lists.has(list)) lists.set(list, lists.size + 1);
      pushBlocks(blocks, [{ kind: 'bullet', html: cleanClone(el).innerHTML, listId: lists.get(list), joinPrev: el.hasAttribute('data-pf-split') }], true);
    } else if (tag === 'P') {
      if (!hasContent(el)) continue;
      const found = readWork(el);
      if (found) {
        works.push(found.work);
        blocks.push({ kind: 'work', html: found.img, work: works.length - 1 });
        if (found.rest) blocks.push({ kind: 'body', html: found.rest });
        continue;
      }
      pushBlocks(blocks, [{ kind: 'body', html: cleanClone(el).innerHTML, joinPrev: el.hasAttribute('data-pf-split') }], true);
    }
  }
  return blocks;
}

function chapterTitle(h2: Element): string {
  const copy = h2.cloneNode(true) as HTMLElement;
  copy.querySelectorAll('.exhibition-num-badge, .page-no-pill').forEach(n => n.remove());
  return (copy.textContent || '').trim();
}

export function readOutline(root: HTMLElement): Outline {
  const wrap = root.querySelector('.exhibition-wrap') || root;
  const hero = wrap.querySelector(':scope > .exhibition-hero');
  const outline: Outline = {
    title: (hero?.querySelector('.vs-cover-title')?.textContent || '').trim(),
    sub: (hero?.querySelector('.vs-cover-deck')?.textContent || '').trim(),
    intro: [],
    chapters: [],
    figures: [],
    works: []
  };
  let count = 0;
  // 冊子で追い込んだ章（ARC-VISUAL-014）は受けるページの中にあるが、文書の順のまま独立した章として読む
  wrap.querySelectorAll(':scope > .exhibition-slab, :scope > .exhibition-slab > .exhibition-slab.is-pf-tucked').forEach(slab => {
    const h2 = slab.querySelector('h2');
    const blocks = readBlocks(slab, outline.figures, outline.works);
    // 続きのページ（版面の比率で分けた章。ARC-VISUAL-012）は、直前の章の展示に足す。行の途中で分けた段落は 1 つに戻す
    if (slab.classList.contains('is-continuation')) {
      const prev = outline.chapters[outline.chapters.length - 1];
      pushBlocks(prev ? prev.blocks : outline.intro, blocks);
      return;
    }
    if (!h2) {
      pushBlocks(outline.intro, blocks);
      return;
    }
    count++;
    const own: Block[] = [];
    pushBlocks(own, blocks);
    outline.chapters.push({ no: String(count).padStart(2, '0'), title: chapterTitle(h2), blocks: own });
  });
  return outline;
}

export function isOutlineEmpty(outline: Outline): boolean {
  return !outline.title && !outline.intro.length && !outline.chapters.length;
}
