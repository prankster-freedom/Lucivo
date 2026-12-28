// @ts-nocheck
import { escapeHtml } from '../utils/escape';
import { decorateAlerts } from '../markdown/callouts';
import { state, runtime } from './state';
import { buildSlabActionsHtml } from './slab-export';
import { getLang, t } from '../i18n';

export const TEMPLATE_LIMITS = {
  leadChars: 160, itemChars: 100, quoteChars: 240, points: [2, 6], steps: [2, 8],
  glossary: [2, 12], glossaryTermChars: 40, glossaryItemChars: 200, glossaryTwoUp: 7
};
// 雛形の項目に入れると組めない要素（入れ子のリスト・コード・表・引用・チェックボックス）
export const TEMPLATE_ITEM_BLOCKERS = 'ul, ol, pre, table, blockquote, input';

// 定義リスト型（FR-VISUAL-011, DTP-VTPL-045）: 「**用語** — 説明」の太字とダッシュ。コロン区切りは要点カード型の書き方のため含めない（RGH-909）
export const GLOSSARY_SEPARATOR_RE = /^\s*[—–―]\s*/;

export function glossaryParts(li) {
  const head = li.firstChild;
  const rest = head && head.nextSibling;
  if (!head || head.nodeName !== 'STRONG' || !rest || rest.nodeType !== Node.TEXT_NODE || !GLOSSARY_SEPARATOR_RE.test(rest.textContent)) return null;
  return { head, rest };
}

export function isGlossaryList(items) {
  const [min, max] = TEMPLATE_LIMITS.glossary;
  return items.length >= min && items.length <= max && items.every(li => {
    const parts = glossaryParts(li);
    return parts && !li.querySelector(TEMPLATE_ITEM_BLOCKERS)
      && parts.head.textContent.trim().length <= TEMPLATE_LIMITS.glossaryTermChars
      && li.textContent.trim().length <= TEMPLATE_LIMITS.glossaryItemChars;
  });
}

// 本文が短い文章だけ（段落 2 つ以下、合計 leadChars 字以内）かどうか。リード型（DTP-VTPL-020）と、
// 解説＋図版型の解説をリードで組むかどうか（DTP-VTPL-060, DD-MERMAID-063）の判定に使う
export function isLeadProse(els) {
  const leadLen = els.reduce((sum, el) => sum + el.textContent.trim().length, 0);
  return els.length >= 1 && els.length <= 2 && els.every(el => el.tagName === 'P') && leadLen > 0 && leadLen <= TEMPLATE_LIMITS.leadChars;
}

export function detectSlabTemplate(els, slotCount) {
  if (slotCount > 0 || els.length === 0) return 'standard';
  const textLen = el => el.textContent.trim().length;
  const tags = els.map(el => el.tagName);

  if (isLeadProse(els)) return 'lead';

  const list = els[els.length - 1];
  const hasIntro = els.length === 2 && tags[0] === 'P';
  if ((els.length === 1 || hasIntro) && (list.tagName === 'UL' || list.tagName === 'OL')) {
    const items = Array.from(list.children);
    if (list.tagName === 'UL' && isGlossaryList(items)) return 'glossary';
    const plain = items.every(li => !li.querySelector(TEMPLATE_ITEM_BLOCKERS) && textLen(li) <= TEMPLATE_LIMITS.itemChars);
    const [min, max] = list.tagName === 'UL' ? TEMPLATE_LIMITS.points : TEMPLATE_LIMITS.steps;
    if (plain && items.length >= min && items.length <= max) return list.tagName === 'UL' ? 'points' : 'steps';
  }

  if (els.length === 1 && tags[0] === 'BLOCKQUOTE') {
    const paras = Array.from(els[0].children);
    if (paras.length >= 1 && paras.length <= 3 && paras.every(p => p.tagName === 'P') && textLen(els[0]) <= TEMPLATE_LIMITS.quoteChars) return 'quote';
  }
  return 'standard';
}

// 要点カードの先頭太字が KPI 数値（例: "120 ms", "99.9%", "+38%", "4.2倍", "0件", "$1.2M"）である場合の判定（FR-VISUAL-006, DTP-VTPL-035）
export const METRIC_TITLE_RE = /^[+\-−±≈~]?[¥$€£]?\d[\d,]*(?:\.\d+)?[ \t]*(?:%|％|ms|s|sec|min|h|fps|Hz|kHz|MHz|GHz|KB|MB|GB|TB|px|rem|em|vw|vh|x|×|倍|件|個|円|万|億|回|人|台|年|月|日|時間|分|秒|字|項目|行|列|枚|種|点|章|節|段|[a-zA-Z]{1,4})?(?:\s*[/／]\s*[a-zA-Z0-9一-龠ぁ-んァ-ヶ]+)?$/;

// 要点カードの全項目の太字タイトルが年・四半期・年月・Phase・Step・vX.Y 等の時系列ラベルである場合の判定（FR-VISUAL-007, DTP-VTPL-036）
export const TIMELINE_TITLE_RE = /^(?:(?:19|20)\d{2}(?:[年/\-.\s]*(?:Q[1-4]|H[12]|[01]?\d(?:月)?))?|Q[1-4]\s*(?:19|20)?\d{2}|(?:Phase|Step|Stage|Wave|Sprint|Day|Week|Month|Year)\s*\d+|第\s*\d+\s*(?:期|世代|段階|フェーズ)|v\d+\.\d+(?:\.\d+)?)$/i;

// 2 項目の要点カードが Before / After（従来 / 新方式、課題 / 解決 等）の対である場合の判定（FR-VISUAL-008, DTP-VTPL-037）
export const COMPARE_BEFORE_RE = /^(?:Before|As[\s-]?Is|Legacy|Old|従来(?:方式|手法)?|旧(?:方式|世代|システム)?|変更前|導入前|課題|問題点)(?:\s*[:：\-—/／(（].*)?$/i;
export const COMPARE_AFTER_RE = /^(?:After|To[\s-]?Be|New|Modern|Lucivo|新(?:方式|手法|世代|システム)?|変更後|導入後|解決(?:策)?|改善後)(?:\s*[:：\-—/／(（].*)?$/i;

// 雛形に合わせて本文要素を組み替える（DD-VISUAL-013〜017, DD-VISUAL-020, DD-VISUAL-022, DD-VISUAL-023）。els はスラブの DOM の中の要素で、直接書き換える
export function applySlabTemplate(template, els) {
  const last = els[els.length - 1];
  if (template === 'lead') {
    const lead = document.createElement('div');
    lead.className = 'vs-lead';
    els[0].before(lead);
    els.forEach(el => lead.appendChild(el));
  } else if (template === 'points') {
    // 列の数は項目の数から決め、最後の行に 1 枚だけ残る端数を作らない（DTP-VTPL-030, RGH-902）
    const items = Array.from(last.children);
    const count = items.length;
    last.classList.add('vs-points');
    last.style.setProperty('--vs-cols', String(count === 4 ? 2 : Math.min(count, 3)));
    last.style.setProperty('--vs-cols-wide', String(count === 4 ? 4 : Math.min(count, 3)));
    // 「**題**: 説明」の項目は、太字を題として切り出し、区切りの : を消す（DTP-VTPL-030）
    const titles = [];
    items.forEach(li => {
      // 主役カード（★/☆ で始まる項目）の判定と記号除去（FR-VISUAL-009, DD-VISUAL-023, DTP-VTPL-031）
      let isFeatured = false;
      const initialHead = li.firstChild;
      if (initialHead && initialHead.nodeType === Node.TEXT_NODE && /^\s*[★☆]\s*/.test(initialHead.textContent || '')) {
        initialHead.textContent = (initialHead.textContent || '').replace(/^\s*[★☆]\s*/, '');
        isFeatured = true;
        if (initialHead.textContent === '') {
          initialHead.remove();
        }
      } else if (initialHead && initialHead.nodeName === 'STRONG' && initialHead.firstChild && initialHead.firstChild.nodeType === Node.TEXT_NODE) {
        if (/^\s*[★☆]\s*/.test(initialHead.firstChild.textContent || '')) {
          initialHead.firstChild.textContent = (initialHead.firstChild.textContent || '').replace(/^\s*[★☆]\s*/, '');
          isFeatured = true;
          if (initialHead.firstChild.textContent === '') {
            initialHead.firstChild.remove();
          }
        }
      }
      if (isFeatured) {
        li.classList.add('vs-point-featured');
      }

      const head = li.firstChild;
      const rest = head && head.nextSibling;
      if (head && head.nodeName === 'STRONG' && rest && rest.nodeType === 3 && /^\s*[:：]/.test(rest.textContent)) {
        head.classList.add('vs-point-title');
        rest.textContent = rest.textContent.replace(/^\s*[:：]\s*/, '');
        const titleText = head.textContent.trim();
        titles.push({ li, head, titleText });
        if (METRIC_TITLE_RE.test(titleText) && !TIMELINE_TITLE_RE.test(titleText)) {
          li.classList.add('vs-metric-item');
          head.classList.add('vs-metric-value');
          if (head.childNodes.length === 1 && head.firstChild.nodeType === Node.TEXT_NODE) {
            const metricParts = /^([+\-−±≈~]?[¥$€£]?\d[\d,]*(?:\.\d+)?)\s*(.+)$/.exec(titleText);
            if (metricParts) {
              const numSpan = document.createElement('span');
              numSpan.className = 'vs-metric-num';
              numSpan.textContent = metricParts[1];
              const unitSpan = document.createElement('span');
              unitSpan.className = 'vs-metric-unit';
              unitSpan.textContent = metricParts[2];
              head.textContent = '';
              head.append(numSpan, unitSpan);
            }
          }
        }
      }
      const ornament = document.createElement('span');
      ornament.className = 'vs-card-ornament';
      ornament.setAttribute('aria-hidden', 'true');
      li.appendChild(ornament);
    });
    // 全項目が時系列・マイルストーン（2026 Q1, Phase 1, v1.0 等）の場合はタイムライン修飾を付与（FR-VISUAL-007）
    if (titles.length === count && titles.every(t => TIMELINE_TITLE_RE.test(t.titleText))) {
      last.classList.add('vs-points-timeline');
      titles.forEach(({ li, head }) => {
        li.classList.remove('vs-metric-item');
        head.classList.remove('vs-metric-value');
        li.classList.add('vs-timeline-item');
        head.classList.add('vs-timeline-badge');
      });
    } else if (count === 2 && titles.length === 2
      && COMPARE_BEFORE_RE.test(titles[0].titleText) && COMPARE_AFTER_RE.test(titles[1].titleText)) {
      // 2 項目が Before / After の対である場合は比較ペア修飾を付与（FR-VISUAL-008）
      last.classList.add('vs-points-compare');
      titles[0].li.classList.add('vs-compare-before');
      titles[1].li.classList.add('vs-compare-after');
    }
  } else if (template === 'glossary') {
    // 箇条書きを定義リストに組み替える。行ごとの div は、2 段組みで用語と説明の対を崩さないため（DD-VISUAL-022）
    const items = Array.from(last.children);
    const dl = document.createElement('dl');
    dl.className = 'vs-glossary';
    if (items.length >= TEMPLATE_LIMITS.glossaryTwoUp) dl.classList.add('is-two-up');
    items.forEach(li => {
      const { head, rest } = glossaryParts(li);
      rest.textContent = rest.textContent.replace(GLOSSARY_SEPARATOR_RE, '');
      const dt = document.createElement('dt');
      dt.append(...head.childNodes);
      head.remove();
      const dd = document.createElement('dd');
      dd.append(...li.childNodes);
      const row = document.createElement('div');
      row.className = 'vs-gloss-row';
      row.append(dt, dd);
      dl.appendChild(row);
    });
    last.replaceWith(dl);
  } else if (template === 'steps') {
    const count = last.children.length;
    last.classList.add('vs-steps');
    if (count > 4) last.classList.add('is-vertical');
    last.style.setProperty('--vs-n', String(count));
    Array.from(last.children).forEach((li, idx) => {
      li.style.setProperty('--vs-i', String(idx));
      if (idx === 0) return;
      const chevron = document.createElement('span');
      chevron.className = 'vs-step-chevron';
      chevron.setAttribute('aria-hidden', 'true');
      li.appendChild(chevron);
    });
  } else if (template === 'quote') {
    last.classList.add('vs-quote');
    const cite = last.lastElementChild;
    if (last.children.length > 1 && /^\s*(—|―|--)/.test(cite.textContent)) cite.classList.add('vs-quote-cite');
  } else if (template === 'standard' && els.length >= 2 && els.every(el => el.tagName === 'UL' || el.tagName === 'OL')) {
    const allShortItems = els.every(list => Array.from(list.querySelectorAll('li')).every(li => li.textContent.trim().length <= 60));
    if (allShortItems) {
      const grid = document.createElement('div');
      grid.className = 'vs-list-grid';
      grid.style.setProperty('--vs-list-cols', String(Math.min(els.length, 3)));
      els[0].before(grid);
      els.forEach(list => {
        const card = document.createElement('div');
        card.className = 'vs-list-card';
        card.appendChild(list);
        grid.appendChild(card);
      });
    }
  }
}

// 本文が長い標準章を広い画面で 2 段組みにする判定とラッパー生成（FR-VISUAL-014, DD-VISUAL-058, #233）
export function shouldUseTwoColumnProse(els) {
  if (els.length >= 2 && els.every(el => el.tagName === 'UL' || el.tagName === 'OL')) return false;
  const paragraphs = els.filter(el => el.tagName === 'P');
  if (paragraphs.length < 2) return false;
  const proseChars = els
    .filter(el => el.tagName === 'P' || el.tagName === 'BLOCKQUOTE' || el.tagName === 'UL' || el.tagName === 'OL')
    .reduce((sum, el) => sum + el.textContent.trim().length, 0);
  return proseChars >= 400;
}

function wrapTwoColumnProse(wrapper, h2) {
  const bodyNodes = Array.from(wrapper.children).filter(el => el !== h2 && !el.classList.contains('front-matter'));
  if (bodyNodes.length === 0) return;
  const colWrap = document.createElement('div');
  colWrap.className = 'vs-two-col-body';
  bodyNodes[0].before(colWrap);
  bodyNodes.forEach(node => colWrap.appendChild(node));
}

export const COVER_LIMITS = { agenda: [3, 15], tags: 4 };

// 表紙とエンドカードに使うフロントマターの値（title / description / tags / author / date / closing / url）を取り出す。
// YAML の完全な解析はしない。先頭の列から始まるキーだけを見て、入れ子のキーは読まない（DD-VISUAL-050）
export function readCoverMeta(yaml) {
  const meta = { title: '', description: '', tags: [], author: '', date: '', closing: '', url: '' };
  if (!yaml) return meta;
  const lines = yaml.split(/\r?\n/);
  const scalar = v => {
    const q = /^(['"])(.*)\1\s*(?:#.*)?$/.exec(v.trim());
    return q ? q[2].trim() : v.replace(/\s+#.*$/, '').trim();
  };
  for (let i = 0; i < lines.length; i++) {
    const m = /^(title|description|tags|author|date|closing|url)[ \t]*:[ \t]*(.*)$/.exec(lines[i]);
    if (!m) continue;
    const [, key, raw] = m;
    // 続く字下げの行（ブロックの値・リスト）を集める
    const block = [];
    for (let j = i + 1; j < lines.length && (/^\s+\S/.test(lines[j]) || lines[j].trim() === ''); j++) {
      if (lines[j].trim()) block.push(lines[j].trim());
    }
    const value = raw.trim();
    if (key === 'tags') {
      if (value.startsWith('[')) {
        meta.tags = value.replace(/^\[|\]\s*(?:#.*)?$/g, '').split(',').map(scalar);
      } else if (value) {
        meta.tags = value.split(',').map(scalar);
      } else {
        meta.tags = block.filter(l => l.startsWith('-')).map(l => scalar(l.replace(/^-\s*/, '')));
      }
      meta.tags = meta.tags.filter(Boolean).slice(0, COVER_LIMITS.tags);
    } else if (key === 'author' || key === 'date' || key === 'closing' || key === 'url') {
      // 入れ子のマップ（author:\n  title: ...）は読まず、単一スカラー値のみ採用する（FR-VISUAL-004）
      if (value && !/^[>|][+-]?$/.test(value)) meta[key] = scalar(value);
    } else {
      meta[key] = (!value || /^[>|][+-]?$/.test(value)) ? block.join(' ') : scalar(value);
    }
  }
  return meta;
}

// 表紙の HTML。文字はすべてエスケープしてから埋め込む（NFR-003）
export function buildCoverHtml(title, meta, agenda, figureCount = 0) {
  const eyebrow = meta.tags.length
    ? `<p class="vs-cover-eyebrow">${meta.tags.map(escapeHtml).join('<span class="vs-cover-sep" aria-hidden="true">/</span>')}</p>`
    : '';
  const deck = meta.description ? `<p class="vs-cover-deck">${escapeHtml(meta.description)}</p>` : '';
  const specItems = [];
  if (meta.author) specItems.push({ kind: 'author', label: meta.author });
  if (meta.date) specItems.push({ kind: 'date', label: meta.date });
  if (agenda.length > 0) specItems.push({ kind: 'stages', label: `${agenda.length} ${agenda.length === 1 ? 'SECTION' : 'SECTIONS'}` });
  if (figureCount > 0) specItems.push({ kind: 'figures', label: `${figureCount} ${figureCount === 1 ? 'FIGURE' : 'FIGURES'}` });
  const specsHtml = specItems.length
    ? `<div class="vs-cover-specs" aria-label="${escapeHtml(t('render.coverSpecsAria'))}">${specItems.map(item =>
      `<span class="vs-cover-spec-pill" data-spec-kind="${item.kind}" data-spec-label="${escapeHtml(item.label)}"></span>`
    ).join('')}</div>`
    : '';
  const [min, max] = COVER_LIMITS.agenda;
  let agendaHtml = '';
  if (agenda.length >= min && agenda.length <= max) {
    // 印刷物の目次と同じく、列の上から下へ読む順に並べる（DTP-VTPL-100）
    const cols = agenda.length <= 6 ? 2 : 3;
    // safe-div: cols は直前で 2 または 3 に確定している
    const rows = Math.ceil(agenda.length / cols);
    agendaHtml = `<ol class="vs-cover-agenda" style="--vs-rows: ${rows};" aria-label="${escapeHtml(t('render.coverAgendaAria'))}">${agenda.map(a => {
      const target = a.target ?? a.no ?? '';
      const noHtml = a.no ? `<span class="vs-cover-agenda-no">${escapeHtml(a.no)}</span>` : '';
      return `<li><button type="button" class="vs-cover-agenda-item" data-stage-target="${escapeHtml(target)}">${noHtml}<span class="vs-cover-agenda-title">${escapeHtml(a.title)}</span></button></li>`;
    }).join('')}</ol>`;
  }
  return `
      <div class="exhibition-hero vs-cover">
        <span class="vs-cover-texture" aria-hidden="true"></span>
        <div class="exhibition-hero-top">
          <span class="exhibition-hero-emblem" aria-hidden="true"></span>
          <div class="four-color-bar"><span></span><span></span><span></span><span></span></div>
        </div>
        ${eyebrow}
        <h1 class="vs-cover-title font-display">${escapeHtml(title)}</h1>
        ${deck}
        ${specsHtml}
        ${agendaHtml}
      </div>`;
}

// 数値の列の判定に使うセルの形（数字に単位・記号が付いたもの）。「—」「-」などの欠損の印は空のセルとみなす（DD-VISUAL-051）
export const NUMERIC_CELL = /^[+\-−±]?[¥$€£]?\d[\d,]*(?:\.\d+)?[ \t]*(?:%|％|[a-zA-Z]{1,3}|件|個|円|倍|回|人|台|年|日|時間|分|秒|字|項目|行|列|枚|×)?$/;
export const EMPTY_CELL = /^(?:[-–—―]|N\/A)?$/i;

// 本文のセルがすべてこの文字数以内で空白を含まない列は、短いラベルの列として折り返さない（DD-VISUAL-051）
export const TABLE_LABEL_CHARS = 10;

// 表の列を調べ、本文のセルがすべて数値の列に .vs-num、短いラベルの列に .vs-label を付ける。
// 数値の揃えは、先頭の列（行の見出し）と、Markdown で揃えを指定した列には付けない
export function markTableColumns(table) {
  const head = Array.from(table.querySelectorAll('thead th'));
  const rows = Array.from(table.querySelectorAll('tbody tr'));
  const cols = head.length || (rows[0] ? rows[0].children.length : 0);
  for (let c = 0; c < cols; c++) {
    const cells = rows.map(r => r.children[c]).filter(Boolean);
    const texts = cells.map(td => td.textContent.trim());
    const filled = texts.filter(t => !EMPTY_CELL.test(t));
    if (!filled.length) continue;
    const all = [head[c], ...cells].filter(Boolean);
    const numeric = c > 0 && filled.every(t => NUMERIC_CELL.test(t)) && !all.some(cell => cell.hasAttribute('align'));
    if (numeric) {
      all.forEach(cell => cell.classList.add('vs-num'));
    } else if (filled.every(t => t.length <= TABLE_LABEL_CHARS && !/\s/.test(t))) {
      cells.forEach(cell => cell.classList.add('vs-label'));
    }
  }
  decorateSymbolBadges(table);
}

const SYMBOL_BADGE_MAP: Record<string, string> = {
  '◎': 'good', '○': 'good', '〇': 'good', '◯': 'good', '✓': 'good', '✔': 'good',
  '△': 'warn', '▲': 'warn',
  '×': 'bad', '✕': 'bad', '✗': 'bad', '✘': 'bad'
};

// セル内が評価記号 1 文字だけのとき、色付きバッジに置き換える（文字自体は残し、検索・コピー・色覚多様性を保つ）
function decorateSymbolBadges(table: HTMLTableElement) {
  table.querySelectorAll('tbody td').forEach(td => {
    if (td.childElementCount > 0) return;
    const sym = (td.textContent || '').trim();
    const kind = SYMBOL_BADGE_MAP[sym];
    if (!kind) return;
    const span = document.createElement('span');
    span.className = 'vs-symbol-badge';
    span.setAttribute('data-vs-badge', kind);
    span.textContent = sym;
    td.textContent = '';
    td.appendChild(span);
  });
}

// Visualモードのコードブロックに言語ラベル・丸端キャレット（AST-109）・ワンクリック Copy ボタンを付与する（FR-VISUAL-010, DD-VISUAL-023）
// ラベルはすべて属性＋CSS 擬似要素で描画し、テキストノードを増やさない（TC-VISUAL-012）
export const CODE_LANG_ALIASES = {
  javascript: 'JS', js: 'JS', typescript: 'TS', ts: 'TS', python: 'PY', py: 'PY',
  bash: 'SH', sh: 'SH', shell: 'SH', zsh: 'SH', markdown: 'MD', md: 'MD', yml: 'YAML'
};

export function decorateCodeBlocks(container) {
  container.querySelectorAll('pre').forEach(pre => {
    if (pre.closest('.front-matter')) return;
    const code = pre.querySelector('code');
    if (!code) return;
    const m = /language-([a-z0-9_+-]+)/i.exec(code.className || '');
    const rawLang = m ? m[1].toLowerCase() : '';
    const langLabel = CODE_LANG_ALIASES[rawLang] || (rawLang ? rawLang.toUpperCase() : 'CODE');
    pre.classList.add('vs-code-block');
    pre.setAttribute('data-code-lang', langLabel);
    const caret = document.createElement('span');
    caret.className = 'vs-code-caret';
    caret.setAttribute('aria-hidden', 'true');
    const copyBtn = document.createElement('button');
    copyBtn.type = 'button';
    copyBtn.className = 'vs-code-copy-btn';
    copyBtn.setAttribute('data-copy-label', 'Copy');
    copyBtn.setAttribute('title', t('render.codeCopyTitle'));
    copyBtn.setAttribute('aria-label', t('render.codeCopyAria'));
    pre.appendChild(caret);
    pre.appendChild(copyBtn);
  });
}

// Visualモードの H2 見出し先頭番号（例: "1. 題名", "01. 題名"）を抽出する。
// 番号がある見出しだけバッジ・透かし番号を出し、元の表記のまま（ゼロ埋めや "STAGE" 付与なし）表示する
export function parseVisualHeadingNumber(text: string): { headingNo: string | null; title: string } {
  const trimmed = (text || '').trim();
  const match = /^(\d+)\.\s*(.+)$/.exec(trimmed);
  if (!match) return { headingNo: null, title: trimmed };
  return { headingNo: match[1], title: match[2].trim() };
}

// 単一のスラブ（章）ノード列を <section class="exhibition-slab ..."> の HTML に組み上げる共通関数（#251 で全体・差分共通化）
function buildVisualSlabSection(nodes, stageNo) {
  const wrapper = document.createElement('div');
  nodes.forEach(n => wrapper.appendChild(n.cloneNode(true)));
  // 脚注の一覧は章の末尾に小さく置く。雛形の判定には入れない（FR-MARKDOWN-008）
  const footnotesEl = wrapper.querySelector(':scope > .lucivo-footnotes');
  const footnotesHtml = footnotesEl ? footnotesEl.outerHTML : '';
  if (footnotesEl) footnotesEl.remove();
  const h2 = wrapper.querySelector('h2');
  let agendaItem = null;
  let stageAttr = '';
  if (h2 && stageNo !== null && stageNo !== undefined) {
    const targetStr = String(stageNo).padStart(2, '0');
    const { headingNo, title } = parseVisualHeadingNumber(h2.textContent || '');
    h2.innerHTML = headingNo
      ? `<span class="exhibition-num-badge">${escapeHtml(headingNo)}</span><span>${escapeHtml(title)}</span>`
      : `<span>${escapeHtml(title)}</span>`;
    agendaItem = { target: targetStr, no: headingNo, title };
    stageAttr = ` data-stage-id="${targetStr}"${headingNo ? ` data-stage-no="${escapeHtml(headingNo)}"` : ''}`;
  }
  const slots = wrapper.querySelectorAll('.lucivo-slot');
  const children = Array.from(wrapper.children);
  const proseEls = children.filter(el => el !== h2 && !el.classList.contains('front-matter') && !el.classList.contains('lucivo-slot') && !el.querySelector('.lucivo-slot'));
  const hasComplexBlock = proseEls.some(el => /^(H[3-6]|TABLE|PRE)$/.test(el.tagName) || el.querySelector('table, pre'));
  const actionsHtml = buildSlabActionsHtml();
  let html = '';
  if (slots.length === 1 && proseEls.length >= 1 && !hasComplexBlock) {
    const fm = wrapper.querySelector(':scope > .front-matter');
    const slotEl = children.find(el => el.classList.contains('lucivo-slot') || el.querySelector('.lucivo-slot'));
    // 解説が短い文章だけのときは、リード型と同じ組み方にして、図と釣り合わせる（DTP-VTPL-060, DD-MERMAID-063, #146）
    const proseInner = proseEls.map(el => el.outerHTML).join('');
    const proseHtml = isLeadProse(proseEls) ? `<div class="vs-lead">${proseInner}</div>` : proseInner;
    const headHtml = `${fm ? fm.outerHTML : ''}${h2 ? h2.outerHTML : ''}`;
    html = `<section class="exhibition-slab exhibition-slab-split vs-tpl-split"${stageAttr}>${headHtml}<div class="exhibition-slab-body"><div class="exhibition-slab-prose">${proseHtml}</div><div class="exhibition-slab-figure">${slotEl.outerHTML}</div></div>${footnotesHtml}${actionsHtml}</section>`;
  } else {
    const template = detectSlabTemplate(proseEls, slots.length);
    applySlabTemplate(template, proseEls);
    const isSingleImg = proseEls.length === 1 && !hasComplexBlock && slots.length === 0
      && proseEls[0].tagName === 'P'
      && proseEls[0].querySelectorAll('img').length === 1
      && !proseEls[0].textContent.trim();
    if (isSingleImg) {
      proseEls[0].classList.add('vs-single-image-wrap');
    }
    const isLongProse = template === 'standard' && shouldUseTwoColumnProse(proseEls);
    if (isLongProse) {
      wrapTwoColumnProse(wrapper, h2);
    }
    const longProseClass = isLongProse ? ' vs-long-prose' : '';
    html = `<section class="exhibition-slab vs-tpl-${template}${longProseClass}"${stageAttr}>${wrapper.innerHTML}${footnotesHtml}${actionsHtml}</section>`;
  }
  return { html, agendaItem };
}

// 複雑な SVG 画像が 1 枚だけ置かれたスラブを判定し、主役表示クラスを付与する（#416）
const svgComplexityCache = new Map<string, boolean>();
const SVG_COMPLEX_ELEMENT_THRESHOLD = 20;

export function enhanceSingleSvgHero(slabEl: HTMLElement): void {
  const wrap = slabEl.querySelector('.vs-single-image-wrap') as HTMLElement | null;
  const img = wrap?.querySelector('img') as HTMLImageElement | null;
  if (!wrap || !img) return;
  const rawSrc = img.getAttribute('src') || '';
  if (!/\.svg($|[?#])/i.test(rawSrc)) return;
  const key = img.src || rawSrc;
  const apply = (isComplex: boolean) => {
    if (!isComplex) return;
    slabEl.classList.add('vs-svg-hero');
    wrap.classList.add('vs-svg-hero-wrap');
  };
  if (svgComplexityCache.has(key)) {
    apply(svgComplexityCache.get(key)!);
    return;
  }
  const fallbackBySize = () => {
    if (img.complete) {
      const ok = img.naturalWidth >= 700;
      svgComplexityCache.set(key, ok);
      apply(ok);
    } else {
      img.addEventListener('load', () => {
        const ok = img.naturalWidth >= 700;
        svgComplexityCache.set(key, ok);
        apply(ok);
      }, { once: true });
    }
  };
  if (typeof fetch !== 'function' || key.startsWith('file:')) {
    fallbackBySize();
    return;
  }
  fetch(key)
    .then(r => (r.ok ? r.text() : Promise.reject(new Error('fetch failed'))))
    .then(text => {
      const doc = new DOMParser().parseFromString(text, 'image/svg+xml');
      const count = doc.querySelectorAll('path, circle, rect, polygon, line, polyline, ellipse, text').length;
      const isComplex = count >= SVG_COMPLEX_ELEMENT_THRESHOLD;
      svgComplexityCache.set(key, isComplex);
      apply(isComplex);
    })
    .catch(fallbackBySize);
}

let cachedActionsLang = '';
let cachedActionsTpl: HTMLTemplateElement | null = null;

function cloneSlabActionsElement(): HTMLElement | null {
  const curLang = getLang();
  if (!cachedActionsTpl || cachedActionsLang !== curLang) {
    cachedActionsLang = curLang;
    cachedActionsTpl = document.createElement('template');
    cachedActionsTpl.innerHTML = buildSlabActionsHtml().trim();
  }
  const first = cachedActionsTpl.content.firstElementChild;
  return first ? (first.cloneNode(true) as HTMLElement) : null;
}

// 一時コンテナ内のノード列から cloneNode や HTML 再パースを介さず直接 <section class="exhibition-slab ..."> を組み上げる
export function buildVisualSlabElementFromContainer(
  temp: HTMLElement,
  stageNo: number | null,
  stripFirstH1 = false
): HTMLElement | null {
  temp.querySelectorAll('table').forEach(markTableColumns);
  decorateCodeBlocks(temp);
  decorateAlerts(temp);
  if (stripFirstH1) {
    const h1 = temp.querySelector('h1');
    if (h1) h1.remove();
  }
  if (!Array.from(temp.childNodes).some(n => n.nodeType === 1 || (n.textContent || '').trim())) {
    return null;
  }

  // 脚注の一覧は章の末尾に小さく置く。雛形の判定には入れない（FR-MARKDOWN-008）
  const footnotesEl = temp.querySelector(':scope > .lucivo-footnotes');
  if (footnotesEl) footnotesEl.remove();

  const h2 = temp.querySelector('h2');
  let stageId = '';
  let headingNo: string | null = null;
  if (h2 && stageNo !== null && stageNo !== undefined) {
    stageId = String(stageNo).padStart(2, '0');
    const parsed = parseVisualHeadingNumber(h2.textContent || '');
    headingNo = parsed.headingNo;
    h2.innerHTML = headingNo
      ? `<span class="exhibition-num-badge">${escapeHtml(headingNo)}</span><span>${escapeHtml(parsed.title)}</span>`
      : `<span>${escapeHtml(parsed.title)}</span>`;
  }

  const slots = temp.querySelectorAll('.lucivo-slot');
  const children = Array.from(temp.children) as HTMLElement[];
  const proseEls = children.filter(
    el => el !== h2 && !el.classList.contains('front-matter') && !el.classList.contains('lucivo-slot') && !el.querySelector('.lucivo-slot')
  );
  const hasComplexBlock = proseEls.some(el => /^(H[3-6]|TABLE|PRE)$/.test(el.tagName) || el.querySelector('table, pre'));
  const actionsEl = cloneSlabActionsElement();
  const section = document.createElement('section');

  if (slots.length === 1 && proseEls.length >= 1 && !hasComplexBlock) {
    section.className = 'exhibition-slab exhibition-slab-split vs-tpl-split';
    if (stageId) section.setAttribute('data-stage-id', stageId);
    if (headingNo) section.setAttribute('data-stage-no', headingNo);
    const fm = temp.querySelector(':scope > .front-matter');
    const slotEl = children.find(el => el.classList.contains('lucivo-slot') || el.querySelector('.lucivo-slot'));
    if (fm) section.appendChild(fm);
    if (h2) section.appendChild(h2);
    const bodyDiv = document.createElement('div');
    bodyDiv.className = 'exhibition-slab-body';
    const proseDiv = document.createElement('div');
    proseDiv.className = 'exhibition-slab-prose';
    // 解説が短い文章だけのときは、リード型と同じ組み方にして、図と釣り合わせる（DTP-VTPL-060, DD-MERMAID-063, #146）
    if (isLeadProse(proseEls)) {
      const leadDiv = document.createElement('div');
      leadDiv.className = 'vs-lead';
      proseEls.forEach(el => leadDiv.appendChild(el));
      proseDiv.appendChild(leadDiv);
    } else {
      proseEls.forEach(el => proseDiv.appendChild(el));
    }
    const figDiv = document.createElement('div');
    figDiv.className = 'exhibition-slab-figure';
    if (slotEl) figDiv.appendChild(slotEl);
    bodyDiv.append(proseDiv, figDiv);
    section.appendChild(bodyDiv);
  } else {
    const template = detectSlabTemplate(proseEls, slots.length);
    applySlabTemplate(template, proseEls);
    const isSingleImg = proseEls.length === 1 && !hasComplexBlock && slots.length === 0
      && proseEls[0].tagName === 'P'
      && proseEls[0].querySelectorAll('img').length === 1
      && !(proseEls[0].textContent || '').trim();
    if (isSingleImg) {
      proseEls[0].classList.add('vs-single-image-wrap');
    }
    const isLongProse = template === 'standard' && shouldUseTwoColumnProse(proseEls);
    if (isLongProse) {
      wrapTwoColumnProse(temp, h2);
    }
    section.className = `exhibition-slab vs-tpl-${template}${isLongProse ? ' vs-long-prose' : ''}`;
    if (stageId) section.setAttribute('data-stage-id', stageId);
    if (headingNo) section.setAttribute('data-stage-no', headingNo);
    while (temp.firstChild) section.appendChild(temp.firstChild);
  }

  if (footnotesEl) section.appendChild(footnotesEl);
  if (actionsEl) section.appendChild(actionsEl);
  return section;
}

// 差分組み直し用: 1 章分のサニタイズ済み HTML を単一スラブ HTML に変換する（#251）
export function buildSingleVisualSlabHtml(cleanSlabHtml, stageNo, stripFirstH1 = false) {
  const temp = document.createElement('div');
  temp.innerHTML = cleanSlabHtml;
  const el = buildVisualSlabElementFromContainer(temp, stageNo, stripFirstH1);
  return el ? el.outerHTML : '';
}

// 差分組み直し用: 表紙・エンドカードの HTML と印刷用タイトルを生成する（#251）
export function buildVisualHeroAndEndCard(heroTitle, yaml, agenda, totalFigures) {
  const coverMeta = readCoverMeta(yaml);
  const resolvedTitle = heroTitle || coverMeta.title || (runtime.currentFileName !== 'untitled.md' ? runtime.currentFileName.replace(/\.[^.]+$/, '') : '');
  const printTitle = (resolvedTitle || '').replace(/[\r\n]+/g, ' ').trim();
  document.documentElement.style.setProperty('--print-doc-title', JSON.stringify(printTitle));
  const heroHtml = resolvedTitle ? buildCoverHtml(resolvedTitle, coverMeta, agenda, totalFigures) : '';
  const endCardHtml = buildEndCardHtml(resolvedTitle, coverMeta);
  return { resolvedTitle, heroHtml, endCardHtml };
}

export function buildVisualStageHtml(cleanHtml, yaml) {
  const temp = document.createElement('div');
  temp.innerHTML = cleanHtml;
  temp.querySelectorAll('table').forEach(markTableColumns);
  decorateCodeBlocks(temp);
  // 雛形の判定より前に置き換え、コールアウトだけの章をステートメント型にしない（FR-MARKDOWN-005）
  decorateAlerts(temp);
  const totalFigures = temp.querySelectorAll('.lucivo-slot').length;

  // 題名は h1、フロントマターの title、読み込んだファイル名の順に探す。どれもなければヒーローを出さない（DD-VISUAL-050）
  const h1 = temp.querySelector('h1');
  let h1Title = '';
  if (h1) {
    h1Title = h1.textContent;
    h1.remove();
  }

  // 要素も文字もないスラブ（h1 の直後に h2 が続く文書で、h1 を除いた後に残る改行だけの部分）は出さない（DD-VISUAL-011）
  const slabs = [];
  let currentNodes = [];
  const pushSlab = nodes => {
    if (nodes.some(n => n.nodeType === 1 || n.textContent.trim())) slabs.push(nodes);
  };
  Array.from(temp.childNodes).forEach(node => {
    if (node.nodeType === 1 && node.tagName === 'H2') {
      pushSlab(currentNodes);
      currentNodes = [node];
    } else {
      currentNodes.push(node);
    }
  });
  pushSlab(currentNodes);

  let slabsHtml = '';
  let sectionCounter = 0;
  const agenda = [];

  slabs.forEach((nodes) => {
    const hasH2 = nodes.some(n => n.nodeType === 1 && (n.tagName === 'H2' || n.querySelector?.('h2')));
    const stageNo = hasH2 ? ++sectionCounter : null;
    const { html, agendaItem } = buildVisualSlabSection(nodes, stageNo);
    slabsHtml += html;
    if (agendaItem) agenda.push(agendaItem);
  });

  // 見出しの文字（textContent）はエスケープしてから埋め込む。そのまま入れると、見出しに書いた
  // &lt;img …&gt; などが HTML として解釈される（NFR-003）
  const { heroHtml, endCardHtml } = buildVisualHeroAndEndCard(h1Title, yaml, agenda, totalFigures);

  // 雛形・バッジ・4 色バーの配色は、スタイルのクラスが定義する --vs-c1〜4 から取る（DTP-VTPL-070）
  const ambientClass = state.ambientEffectsEnabled ? ' has-ambient-effects' : '';
  return `
    <div class="exhibition-wrap vs-theme-${state.infographicStyle}${ambientClass}">
      ${heroHtml}
      ${slabsHtml}
      ${endCardHtml}
    </div>
  `;
}

// ステージ発表の最終シーン（エンドカード）。closing または url があるときだけ出力する（#212）
function buildEndCardHtml(heroTitle: string, meta: { author: string; closing: string; url: string }) {
  if (!meta.closing && !meta.url) return '';
  const closingHtml = meta.closing ? `<p class="vs-endcard-closing font-display">${escapeHtml(meta.closing)}</p>` : '';
  const metaParts = [heroTitle, meta.author].filter(Boolean).map(escapeHtml);
  const metaHtml = metaParts.length ? `<p class="vs-endcard-meta">${metaParts.join(' ／ ')}</p>` : '';
  let urlHtml = '';
  if (meta.url) {
    const safeUrl = /^(?:https?:\/\/|mailto:)/i.test(meta.url);
    urlHtml = safeUrl
      ? `<a class="vs-endcard-url" href="${escapeHtml(meta.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(meta.url)}</a>`
      : `<span class="vs-endcard-url">${escapeHtml(meta.url)}</span>`;
  }
  return `
      <section class="exhibition-slab vs-endcard" aria-label="${escapeHtml(t('render.endcardAria'))}">
        <span class="vs-cover-texture" aria-hidden="true"></span>
        <div class="exhibition-hero-top">
          <span class="exhibition-hero-emblem" aria-hidden="true"></span>
          <div class="four-color-bar"><span></span><span></span><span></span><span></span></div>
        </div>
        ${closingHtml}
        ${metaHtml}
        ${urlHtml}
      </section>`;
}

/* ==========================================================================
   ローカルの画像（FR-MARKDOWN-006, DD-MARKDOWN-050〜052）
   ========================================================================== */
// 画像の src に書いたローカルのパスを file:// の URL に直す。直せないもの（相対パス、http など）は null を返す。
