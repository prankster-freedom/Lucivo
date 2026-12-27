/* ==========================================================================
   PlantUML ユースケース図 テキスト計測・層分け・アクター分類（DD-PLANTUML-012）
   ・DOM 非依存のテキスト幅計測・自動折り返し（CJK / ASCII 対応）
   ・要素寸法計測、関係ラベル整形
   ・ユースケース間関係に基づくトポロジカル層分け、主/副アクター振り分け
   ========================================================================== */
import type { UseCaseElement, UseCaseRelation } from './types';

export const FONT_SIZE_UC = 14;
export const FONT_SIZE_ACTOR = 14;
export const FONT_SIZE_LABEL = 12;
export const FONT_SIZE_NOTE = 12.5;
export const FONT_SIZE_TITLE = 18;
export const LINE_HEIGHT_RATIO = 1.32;

export const ACTOR_ICON_W = 42;
export const ACTOR_ICON_H = 54;
export const UC_MAX_TEXT_W = 300;
export const NOTE_MAX_TEXT_W = 210;
export const LABEL_MAX_TEXT_W = 170;

export interface MeasuredUseCaseElement {
  width: number;
  height: number;
  lines: string[];
}

export function isWideChar(code: number): boolean {
  return (
    (code >= 0x2e80 && code <= 0x9fff)
    || (code >= 0xf900 && code <= 0xfaff)
    || (code >= 0xff00 && code <= 0xffef)
    || (code >= 0x3000 && code <= 0x30ff)
    || (code >= 0xac00 && code <= 0xd7af)
  );
}

export function estimateTextWidth(text: string, fontSize: number): number {
  let width = 0;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (isWideChar(code)) {
      width += fontSize * 0.98;
    } else if (code === 32) {
      width += fontSize * 0.34;
    } else if ('ijlI1.,:;|!'.includes(text[i])) {
      width += fontSize * 0.34;
    } else if ('mwMW@#%&'.includes(text[i])) {
      width += fontSize * 0.82;
    } else {
      width += fontSize * 0.58;
    }
  }
  return Math.ceil(width);
}

export function wrapText(text: string, maxWidth: number, fontSize: number): string[] {
  const paragraphs = text.split('\n');
  const out: string[] = [];

  for (const para of paragraphs) {
    const trimmed = para.trim();
    if (!trimmed) {
      out.push('');
      continue;
    }
    if (estimateTextWidth(trimmed, fontSize) <= maxWidth) {
      out.push(trimmed);
      continue;
    }

    // 2 行に収まる長さの場合は均等分割して 1〜2 文字の寡婦行を防ぐ
    const totalW = estimateTextWidth(trimmed, fontSize);
    if (totalW <= maxWidth * 1.85) {
      const targetW = totalW / 2;
      let bestIdx = -1;
      let bestScore = Infinity;
      let accW = 0;
      for (let k = 0; k < trimmed.length - 1; k++) {
        accW += estimateTextWidth(trimmed[k], fontSize);
        const leftLen = k + 1;
        const rightLen = trimmed.length - leftLen;
        if (leftLen < 3 || rightLen < 3) continue;
        const ch = trimmed[k];
        const nextCh = trimmed[k + 1];
        // 開き括弧の直後では区切らない（行末に開き括弧が孤立するのを防ぐ）
        if (ch === '（' || ch === '(') continue;
        // スペースや記号の直後、または開き括弧の直前を優先して区切る
        const isBreakChar = ch === ' ' || ch === '・' || ch === '／' || ch === '/' || ch === '、' || nextCh === '（' || nextCh === '(';
        const dist = Math.abs(accW - targetW);
        const score = isBreakChar ? dist * 0.45 : dist;
        if (score < bestScore) {
          bestScore = score;
          bestIdx = k + 1;
        }
      }
      if (bestIdx > 0) {
        const line1 = trimmed.slice(0, bestIdx).trim();
        const line2 = trimmed.slice(bestIdx).trim();
        if (line1 && line2) {
          out.push(line1, line2);
          continue;
        }
      }
    }

    let current = '';
    let i = 0;
    while (i < trimmed.length) {
      const ch = trimmed[i];
      // 英語の単語はスペース単位で折り返す
      if (!isWideChar(ch.charCodeAt(0)) && ch !== ' ') {
        let j = i;
        while (j < trimmed.length && trimmed[j] !== ' ' && !isWideChar(trimmed.charCodeAt(j))) {
          j++;
        }
        const word = trimmed.slice(i, j);
        const candidate = current ? current + word : word;
        if (current && estimateTextWidth(candidate, fontSize) > maxWidth) {
          out.push(current.trimEnd());
          current = word;
        } else {
          current = candidate;
        }
        i = j;
        continue;
      }

      const candidate = current + ch;
      if (current && estimateTextWidth(candidate, fontSize) > maxWidth) {
        out.push(current.trimEnd());
        current = ch === ' ' ? '' : ch;
      } else {
        current = candidate;
      }
      i++;
    }
    if (current.trim()) out.push(current.trimEnd());
  }

  return out.length > 0 ? out : [''];
}

export function measureUseCaseElement(el: UseCaseElement): MeasuredUseCaseElement {
  if (el.kind === 'actor') {
    const lines = wrapText(el.label, 140, FONT_SIZE_ACTOR);
    const maxLineW = Math.max(...lines.map(l => estimateTextWidth(l, FONT_SIZE_ACTOR)), ACTOR_ICON_W);
    const stereoH = el.stereotype ? 16 : 0;
    const textH = lines.length * Math.ceil(FONT_SIZE_ACTOR * LINE_HEIGHT_RATIO);
    return {
      width: Math.max(76, maxLineW + 16),
      height: ACTOR_ICON_H + 10 + stereoH + textH,
      lines
    };
  }

  const lines = wrapText(el.label, UC_MAX_TEXT_W, FONT_SIZE_UC);
  const maxLineW = Math.max(...lines.map(l => estimateTextWidth(l, FONT_SIZE_UC)), 64);
  const stereoW = el.stereotype ? estimateTextWidth(`«${el.stereotype}»`, 11) : 0;
  const contentW = Math.max(maxLineW, stereoW);
  const stereoH = el.stereotype ? 16 : 0;
  const contentH = lines.length * Math.ceil(FONT_SIZE_UC * LINE_HEIGHT_RATIO) + stereoH;

  // 楕円の内接矩形に収まるよう横方向をゆとり取り、縦方向はスリムに抑えて全体の縦長化を防ぐ
  const width = Math.max(148, Math.ceil(contentW * 1.18 + 48));
  const height = Math.max(44, Math.ceil(contentH * 1.15 + 18));
  return { width, height, lines };
}

export function formatRelationLabel(raw: string | undefined): string[] {
  if (!raw) return [];
  const formatted = raw.replace(/<<([^>]+)>>/g, '«$1»');
  return wrapText(formatted, LABEL_MAX_TEXT_W, FONT_SIZE_LABEL);
}

/**
 * コンテナ内のユースケース群を、ユースケース間関係（include/extend 等）に基づき
 * トポロジカル層（列または行）へ分割する。
 */
export function assignUseCaseLayers(
  ids: string[],
  relations: UseCaseRelation[]
): string[][] {
  if (ids.length === 0) return [];
  const idSet = new Set(ids);
  const inDegree = new Map<string, number>();
  const outgoing = new Map<string, string[]>();
  const orderMap = new Map<string, number>();

  ids.forEach((id, idx) => {
    inDegree.set(id, 0);
    outgoing.set(id, []);
    orderMap.set(id, idx);
  });

  for (const rel of relations) {
    if (!idSet.has(rel.from) || !idSet.has(rel.to) || rel.from === rel.to) continue;
    // 有向関係は from -> to へ層を進める
    if (rel.endHead !== 'none' && rel.startHead === 'none') {
      outgoing.get(rel.from)!.push(rel.to);
      inDegree.set(rel.to, (inDegree.get(rel.to) ?? 0) + 1);
    } else if (rel.startHead !== 'none' && rel.endHead === 'none') {
      outgoing.get(rel.to)!.push(rel.from);
      inDegree.set(rel.from, (inDegree.get(rel.from) ?? 0) + 1);
    }
  }

  const layerOf = new Map<string, number>();
  const queue: string[] = ids.filter(id => (inDegree.get(id) ?? 0) === 0);
  const visited = new Set<string>();

  while (queue.length > 0) {
    const cur = queue.shift()!;
    if (visited.has(cur)) continue;
    visited.add(cur);
    const curLayer = layerOf.get(cur) ?? 0;
    for (const next of outgoing.get(cur) ?? []) {
      const nextLayer = Math.max(layerOf.get(next) ?? 0, curLayer + 1);
      layerOf.set(next, nextLayer);
      const deg = (inDegree.get(next) ?? 1) - 1;
      inDegree.set(next, deg);
      if (deg <= 0 && !visited.has(next)) {
        queue.push(next);
      }
    }
  }

  // 循環を含む残余ノードは層 0 へ
  for (const id of ids) {
    if (!layerOf.has(id)) layerOf.set(id, 0);
  }

  const maxLayer = Math.max(...Array.from(layerOf.values()), 0);
  const layers: string[][] = Array.from({ length: maxLayer + 1 }, () => []);
  for (const id of ids) {
    layers[layerOf.get(id) ?? 0].push(id);
  }
  for (const layer of layers) {
    layer.sort((a, b) => (orderMap.get(a) ?? 0) - (orderMap.get(b) ?? 0));
  }
  return layers.filter(l => l.length > 0);
}

/**
 * 外部アクターを主アクター（左側）と副アクター（右側）に振り分ける。
 */
export function classifyActors(
  actors: UseCaseElement[],
  relations: UseCaseRelation[]
): { primary: UseCaseElement[]; secondary: UseCaseElement[] } {
  const actorIds = new Set(actors.map(a => a.id));
  const primary: UseCaseElement[] = [];
  const secondary: UseCaseElement[] = [];

  for (const actor of actors) {
    let outgoingToNonActor = 0;
    let incomingFromNonActor = 0;
    let forcedRight = false;

    for (const rel of relations) {
      if (rel.from === actor.id && !actorIds.has(rel.to)) {
        if (rel.directionHint === 'left') forcedRight = true;
        else outgoingToNonActor++;
      } else if (rel.to === actor.id && !actorIds.has(rel.from)) {
        if (rel.directionHint === 'right') forcedRight = true;
        if (rel.endHead !== 'none' && rel.startHead === 'none') {
          incomingFromNonActor++;
        } else {
          outgoingToNonActor++;
        }
      }
    }

    // ユースケースから矢印を受けるのみの副アクター、または明示的に右指定のアクターを右側へ
    if (forcedRight || (incomingFromNonActor > 0 && outgoingToNonActor === 0)) {
      secondary.push(actor);
    } else {
      primary.push(actor);
    }
  }

  return { primary, secondary };
}
