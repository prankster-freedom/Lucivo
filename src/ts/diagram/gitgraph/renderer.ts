/* ==========================================================================
   Git グラフ SVG レンダラー（固定トラック配置 ＋ 右側可動ポインタ）
   確定仕様（#561）:
   - ブランチごとの固定トラック配置 ＋ 薄いトラック補助線（破線）
   - エッジはコミット間の親子関係（DAG）のみ、トラック色分け、矢印なし（左→右）
   - ブランチポインタは右端揃え（commit ◀── branch）
   - HEAD は連鎖ポインタ（branch ◀── HEAD）、表示／非表示を切替可能
   - コミット ID はノード下、表示／非表示を切替可能
   - タグはコミット上ラベル、マージコミットは二重リング
   ========================================================================== */
import { escapeHtml } from '../../utils/escape';
import { mixHex } from '../../utils/color';
import { safeMod } from '../../utils/safe-math';
import { getDiagramSpec } from '../mermaid-config';
import { state } from '../../ui/state';
import { computeReachableCommits } from './engine';
import type {
  GitCommit,
  GitGraphDisplayOptions,
  GitGraphLayoutHints,
  GitGraphPalette,
  GitGraphState
} from './types';

const LIGHT_TRACK_PALETTE = [
  '#2563EB', // Blue
  '#B45309', // Amber/Brown
  '#059669', // Emerald
  '#7C3AED', // Violet
  '#DC2626', // Red
  '#0891B2'  // Cyan
];

const DARK_TRACK_PALETTE = [
  '#60A5FA', // Blue
  '#F59E0B', // Amber
  '#34D399', // Emerald
  '#A78BFA', // Violet
  '#F87171', // Red
  '#22D3EE'  // Cyan
];

export function resolveGitGraphPalette(isVisual: boolean): GitGraphPalette {
  const spec: any = getDiagramSpec(isVisual);
  const isDark = state.appearance === 'dark';
  const canvasBg: string = spec?.canvasBg || (isDark ? '#0F172A' : '#FFFFFF');
  const cardBg: string = spec?.nodeBg || canvasBg;
  const text: string = spec?.nodeText || (isDark ? '#F1F5F9' : '#0F172A');
  const mutedText = mixHex(text, canvasBg, isDark ? 0.38 : 0.44);
  const border: string = spec?.clusterBorder || mixHex(text, canvasBg, isDark ? 0.72 : 0.8);
  const guideLine = mixHex(text, canvasBg, isDark ? 0.74 : 0.78);
  const primary: string = spec?.nodeStroke || (isDark ? '#60A5FA' : '#2563EB');

  const baseTracks = isDark ? DARK_TRACK_PALETTE : LIGHT_TRACK_PALETTE;
  const tracks = [primary, ...baseTracks.filter(c => c.toLowerCase() !== primary.toLowerCase())];

  return {
    canvasBg,
    cardBg,
    text,
    mutedText,
    border,
    guideLine,
    headBg: primary,
    headText: isDark ? '#0F172A' : '#FFFFFF',
    tagBg: mixHex(text, canvasBg, isDark ? 0.88 : 0.94),
    tagBorder: border,
    tagText: mutedText,
    highlightRing: isDark ? '#FBBF24' : '#D97706',
    tracks
  };
}

function measureTextWidth(text: string): number {
  let w = 0;
  for (const ch of text) {
    // 非 ASCII（全角文字など）は広めに見積もる
    w += ch.charCodeAt(0) > 0x7f ? 12.6 : 7.4;
  }
  return w;
}

function estimateBadgeWidth(text: string, extra = 22): number {
  return Math.max(46, Math.ceil(measureTextWidth(text) + extra));
}

function getTrackColor(palette: GitGraphPalette, idx: number): string {
  return palette.tracks[safeMod(Math.abs(idx), palette.tracks.length, 0)] ?? LIGHT_TRACK_PALETTE[0];
}

interface PositionedNode extends GitCommit {
  idx: number;
  row: number;
  orphan: boolean;
  x: number;
  y: number;
}

interface BranchRefItem {
  kind: 'branch' | 'detached-head';
  name: string;
  isHead: boolean;
  colorIdx: number;
}

interface PointerPlan {
  node: PositionedNode;
  ref: BranchRefItem;
  anchorX: number;
  boxY: number;
  centerY: number;
  bw: number;
  headBox: { x: number; y: number; w: number; h: number } | null;
  hasLaterCommitOnSameRow: boolean;
}

export function renderGitGraphSvg(
  st: GitGraphState,
  options: GitGraphDisplayOptions,
  palette: GitGraphPalette,
  showOrphans = true,
  layoutHints?: GitGraphLayoutHints
): string {
  const reachable = computeReachableCommits(st);
  const commits = showOrphans
    ? st.commits
    : st.commits.filter(c => reachable.has(c.id));

  // トラック順は branchOrder（明示指定があれば優先、なければトラック番号順）で整列
  const trackOrderMap = new Map<number, number>();
  for (const [bName, tr] of Object.entries(st.branchTrack)) {
    const ord = st.branchOrder[bName] ?? tr;
    if (!trackOrderMap.has(tr) || ord < trackOrderMap.get(tr)!) {
      trackOrderMap.set(tr, ord);
    }
  }
  const trackSet = new Set<number>(commits.map(c => c.track));
  for (const bName of Object.keys(st.branches)) {
    const tr = st.branchTrack[bName];
    if (tr !== undefined) trackSet.add(tr);
  }
  const fixedOrder = new Map<number, number>();
  if (layoutHints?.fixedTracks) {
    layoutHints.fixedTracks.forEach((tr, idx) => {
      fixedOrder.set(tr, idx);
      trackSet.add(tr);
    });
  }
  const usedTracks = [...trackSet].sort((a, b) => {
    const fa = fixedOrder.get(a);
    const fb = fixedOrder.get(b);
    if (fa !== undefined && fb !== undefined) return fa - fb;
    if (fa !== undefined) return -1;
    if (fb !== undefined) return 1;
    const oa = trackOrderMap.get(a) ?? a;
    const ob = trackOrderMap.get(b) ?? b;
    return oa !== ob ? oa - ob : a - b;
  });
  const trackToRow = new Map(usedTracks.map((tr, i) => [tr, i]));
  const rowCount = Math.max(1, usedTracks.length);

  const colStep = 76;
  const rowStep = 66;
  const padLeft = 44;
  const padTop = 44;
  const padBottom = options.showCommitId ? 48 : 34;

  const nodes: PositionedNode[] = commits.map((c, idx) => {
    const row = trackToRow.get(c.track) ?? 0;
    return {
      ...c,
      idx,
      row,
      orphan: !reachable.has(c.id),
      x: padLeft + idx * colStep,
      y: padTop + row * rowStep
    };
  });
  const byId = new Map(nodes.map(n => [n.id, n]));

  // 各コミットに紐づくブランチ／detached HEAD を収集
  const branchRefsByCommit = new Map<string, BranchRefItem[]>();
  const branchNames = Object.keys(st.branches).sort((a, b) => {
    const aHead = st.head.type === 'branch' && st.head.ref === a ? -1 : 0;
    const bHead = st.head.type === 'branch' && st.head.ref === b ? -1 : 0;
    if (aHead !== bHead) return aHead - bHead;
    const oa = st.branchOrder[a] ?? st.branchTrack[a] ?? 0;
    const ob = st.branchOrder[b] ?? st.branchTrack[b] ?? 0;
    return oa - ob;
  });

  for (const bName of branchNames) {
    const cid = st.branches[bName];
    if (!byId.has(cid)) continue;
    if (!branchRefsByCommit.has(cid)) branchRefsByCommit.set(cid, []);
    branchRefsByCommit.get(cid)!.push({
      kind: 'branch',
      name: bName,
      isHead: st.head.type === 'branch' && st.head.ref === bName,
      colorIdx: st.branchTrack[bName] ?? 0
    });
  }

  if (options.showHead && st.head.type === 'detached' && st.head.commitId && byId.has(st.head.commitId)) {
    const cid = st.head.commitId;
    if (!branchRefsByCommit.has(cid)) branchRefsByCommit.set(cid, []);
    branchRefsByCommit.get(cid)!.push({
      kind: 'detached-head',
      name: 'HEAD (detached)',
      isHead: true,
      colorIdx: 0
    });
  }

  // タグが存在するコミットの最大スタック数を計算して上部余白を確保
  let maxTopTags = 0;
  for (const n of nodes) {
    const tags = st.tags[n.id];
    if (tags && tags.length > 0 && n.row === 0) {
      if (tags.length > maxTopTags) maxTopTags = tags.length;
    }
  }
  const extraTop = maxTopTags > 0 ? 12 + (maxTopTags - 1) * 24 : 0;

  const maxXByRow = new Map<number, number>();
  for (const n of nodes) {
    const prev = maxXByRow.get(n.row) ?? -1;
    if (n.x > prev) maxXByRow.set(n.row, n.x);
  }
  const globalMaxCommitX = nodes.length > 0 ? Math.max(...nodes.map(n => n.x)) : padLeft;

  const badgeH = 22;
  const badgeGap = 5;
  const headChainGap = 18;
  const rightRailX = globalMaxCommitX + 46;

  const pointerPlans: PointerPlan[] = [];
  let maxRightX = globalMaxCommitX + 64;
  let maxBottomY = padTop + (rowCount - 1) * rowStep + padBottom;

  // 各ブランチポインタは常に自身のトラック行（補助線の延長上）へ固定配置し、
  // ステップ送り中にブランチの縦位置が上下にぶれるのを防ぐ。
  // detached HEAD のみ指しているコミットの行へ配置する。
  const entriesByRow = new Map<
    number,
    Array<{ node: PositionedNode; ref: BranchRefItem; hasLaterCommitOnSameRow: boolean }>
  >();
  for (const [cid, refs] of branchRefsByCommit.entries()) {
    const node = byId.get(cid)!;
    const hasLaterCommitOnSameRow = (maxXByRow.get(node.row) ?? node.x) > node.x;
    for (const ref of refs) {
      const ownTrack = ref.kind === 'branch' ? st.branchTrack[ref.name] : undefined;
      const targetRow =
        ownTrack !== undefined && trackToRow.has(ownTrack) ? trackToRow.get(ownTrack)! : node.row;
      if (!entriesByRow.has(targetRow)) entriesByRow.set(targetRow, []);
      entriesByRow.get(targetRow)!.push({ node, ref, hasLaterCommitOnSameRow });
    }
  }

  let minNextBoxY = 8 - extraTop;
  const sortedRows = [...entriesByRow.keys()].sort((a, b) => a - b);
  for (const row of sortedRows) {
    const rowEntries = entriesByRow.get(row)!;
    // 同一行に複数ポインタが重なる場合のみ、上迂回線を使う左側コミットを上側に配置
    rowEntries.sort((a, b) => {
      if (a.hasLaterCommitOnSameRow !== b.hasLaterCommitOnSameRow) {
        return a.hasLaterCommitOnSameRow ? -1 : 1;
      }
      if (a.node.x !== b.node.x) return a.node.x - b.node.x;
      if (a.ref.isHead !== b.ref.isHead) return a.ref.isHead ? -1 : 1;
      return a.ref.name.localeCompare(b.ref.name);
    });

    const rowY = padTop + row * rowStep;
    const totalH = rowEntries.length * badgeH + (rowEntries.length - 1) * badgeGap;
    const desiredStartY = rowY - totalH / 2;
    const startY = Math.max(minNextBoxY, desiredStartY);

    rowEntries.forEach((entry, i) => {
      const { node, ref, hasLaterCommitOnSameRow } = entry;
      const boxY = startY + i * (badgeH + badgeGap);
      const centerY = boxY + badgeH / 2;
      minNextBoxY = boxY + badgeH + badgeGap;
      const bw = estimateBadgeWidth(ref.name, ref.kind === 'detached-head' ? 18 : 24);
      let endX = rightRailX + bw;

      let headBox: { x: number; y: number; w: number; h: number } | null = null;
      if (options.showHead && ref.isHead && ref.kind === 'branch') {
        const hw = estimateBadgeWidth('HEAD', 16);
        const hx = rightRailX + bw + headChainGap;
        headBox = { x: hx, y: boxY, w: hw, h: badgeH };
        endX = hx + hw;
      }

      if (endX + 24 > maxRightX) maxRightX = endX + 24;
      if (boxY + badgeH + 20 > maxBottomY) maxBottomY = boxY + badgeH + 20;

      pointerPlans.push({
        node,
        ref,
        anchorX: rightRailX,
        boxY,
        centerY,
        bw,
        headBox,
        hasLaterCommitOnSameRow
      });
    });
  }

  const width = Math.max(320, Math.ceil(maxRightX), layoutHints?.minWidth || 0);
  const height = Math.max(120, Math.ceil(maxBottomY + extraTop), layoutHints?.minHeight || 0);
  const fontMono = 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace';

  const mergeEventAttr = st.lastEvent?.type === 'merge'
    ? ` data-merge-kind="${escapeHtml(st.lastEvent.mergeKind)}"`
      + (st.lastEvent.commitId ? ` data-merge-commit="${escapeHtml(st.lastEvent.commitId)}"` : '')
    : '';
  const parts: string[] = [];
  parts.push(
    `<svg xmlns="http://www.w3.org/2000/svg" class="lucivo-gitgraph-svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" style="max-width: ${width}px; height: auto;" role="img" aria-roledescription="gitGraph" aria-label="Git commit graph"${mergeEventAttr}>`
  );
  parts.push(`<g transform="translate(0, ${extraTop})">`);

  // 1. 薄いトラック補助線（行揃えガイド）
  if (nodes.length > 0) {
    parts.push('<g class="gitgraph-track-guides">');
    for (let r = 0; r < rowCount; r++) {
      const y = padTop + r * rowStep;
      const x1 = padLeft - 14;
      const x2 = globalMaxCommitX + 18;
      parts.push(
        `<line x1="${x1}" y1="${y}" x2="${x2}" y2="${y}" stroke="${palette.guideLine}" stroke-width="1.25" stroke-dasharray="4 4" />`
      );
    }
    parts.push('</g>');
  } else {
    // コミット 0 件（Step 0 初期状態）のガイド表示
    const y0 = padTop;
    const initLabel = `${st.mainBranchName} (initial)`;
    parts.push('<g class="gitgraph-empty-state">');
    parts.push(
      `<line x1="${padLeft - 14}" y1="${y0}" x2="${Math.max(200, width - 48)}" y2="${y0}" stroke="${palette.guideLine}" stroke-width="1.25" stroke-dasharray="4 4" />`
    );
    parts.push(
      `<circle cx="${padLeft}" cy="${y0}" r="7" fill="${palette.cardBg}" stroke="${palette.guideLine}" stroke-width="1.8" stroke-dasharray="3 2" />`
    );
    parts.push(
      `<text x="${padLeft + 18}" y="${y0 + 4}" font-size="12" font-family="${fontMono}" fill="${palette.mutedText}">${escapeHtml(initLabel)}</text>`
    );
    parts.push('</g>');
  }

  // 2. DAG エッジ（トラック色分け・矢印なし・左→右・コミット間のみ）
  parts.push('<g class="gitgraph-edges">');
  for (const child of nodes) {
    child.parents.forEach((pid, pIndex) => {
      const parent = byId.get(pid);
      if (!parent) return;
      const isOrphanEdge = child.orphan || parent.orphan;
      const colorTrack = pIndex === 0 ? child.track : parent.track;
      const strokeColor = getTrackColor(palette, colorTrack);
      const opacity = isOrphanEdge ? '0.35' : '0.9';
      const dash = isOrphanEdge ? ' stroke-dasharray="5 4"' : '';
      const edgeKey = `${pid}->${child.id}`;

      let d: string;
      if (parent.y === child.y) {
        d = `M ${parent.x} ${parent.y} L ${child.x} ${child.y}`;
      } else {
        const dx = child.x - parent.x;
        const c1x = parent.x + Math.min(dx * 0.45, 36);
        const c2x = child.x - Math.min(dx * 0.45, 36);
        d = `M ${parent.x} ${parent.y} C ${c1x} ${parent.y}, ${c2x} ${child.y}, ${child.x} ${child.y}`;
      }
      parts.push(
        `<path class="gitgraph-edge" data-edge-key="${escapeHtml(edgeKey)}" data-orphan="${isOrphanEdge ? '1' : '0'}" d="${d}" fill="none" stroke="${strokeColor}" stroke-width="2.5" stroke-linecap="round" opacity="${opacity}"${dash} />`
      );
    });

    if (child.cherrySource && byId.has(child.cherrySource)) {
      const src = byId.get(child.cherrySource)!;
      const midY = Math.max(src.y, child.y) + 26;
      const d = `M ${src.x} ${src.y + 10} Q ${(src.x + child.x) / 2} ${midY} ${child.x} ${child.y + 10}`;
      const cherryKey = `${child.cherrySource}->${child.id}`;
      parts.push(
        `<path class="gitgraph-cherry-edge" data-cherry-key="${escapeHtml(cherryKey)}" d="${d}" fill="none" stroke="${palette.mutedText}" stroke-width="1.5" stroke-dasharray="3 3" opacity="0.55" />`
      );
    }
  }
  parts.push('</g>');

  // 3. 右端揃えポインタ（ブランチ & 連鎖 HEAD）
  parts.push('<g class="gitgraph-refs">');
  for (const p of pointerPlans) {
    const { node, ref, anchorX, boxY, centerY, bw, headBox, hasLaterCommitOnSameRow } = p;
    const color = ref.kind === 'detached-head' ? palette.highlightRing : getTrackColor(palette, ref.colorIdx);
    const targetX = node.x + 13;
    const targetY = node.y;

    parts.push(`<g class="gitgraph-ref-connector" data-ref-name="${escapeHtml(ref.name)}">`);
    if (hasLaterCommitOnSameRow) {
      const detourY = node.y - 22;
      const midX = anchorX - 12;
      const entryX = anchorX - 24;
      const exitX = node.x + 32;
      const pathD = `M ${anchorX} ${centerY} C ${midX} ${centerY}, ${midX} ${detourY}, ${entryX} ${detourY} L ${exitX} ${detourY} C ${node.x + 20} ${detourY}, ${targetX + 12} ${targetY}, ${targetX + 3} ${targetY}`;
      parts.push(
        `<path d="${pathD}" fill="none" stroke="${color}" stroke-width="1.5" opacity="0.85" />`
      );
      parts.push(
        `<path d="M ${targetX + 6} ${targetY - 4} L ${targetX} ${targetY} L ${targetX + 6} ${targetY + 4} Z" fill="${color}" />`
      );
    } else if (Math.abs(centerY - targetY) < 1) {
      parts.push(
        `<line x1="${anchorX}" y1="${centerY}" x2="${targetX + 3}" y2="${targetY}" stroke="${color}" stroke-width="1.5" opacity="0.85" />`
      );
      parts.push(
        `<path d="M ${targetX + 6} ${targetY - 4} L ${targetX} ${targetY} L ${targetX + 6} ${targetY + 4} Z" fill="${color}" />`
      );
    } else {
      const midX = anchorX - 12;
      const pathD = `M ${anchorX} ${centerY} C ${midX} ${centerY}, ${midX} ${targetY}, ${targetX + 3} ${targetY}`;
      parts.push(
        `<path d="${pathD}" fill="none" stroke="${color}" stroke-width="1.5" opacity="0.85" />`
      );
      parts.push(
        `<path d="M ${targetX + 6} ${targetY - 4} L ${targetX} ${targetY} L ${targetX + 6} ${targetY + 4} Z" fill="${color}" />`
      );
    }
    parts.push('</g>');

    parts.push(
      `<g class="gitgraph-ref" data-ref-name="${escapeHtml(ref.name)}" data-anchor-x="${anchorX}" data-center-y="${centerY}">`
    );
    if (ref.kind === 'detached-head') {
      parts.push(`<rect x="${anchorX}" y="${boxY}" width="${bw}" height="${badgeH}" rx="5" fill="${color}" />`);
      parts.push(
        `<text x="${anchorX + bw / 2}" y="${centerY + 4}" text-anchor="middle" font-size="12" font-weight="600" font-family="${fontMono}" fill="${palette.headText}">${escapeHtml(ref.name)}</text>`
      );
    } else {
      parts.push(
        `<rect x="${anchorX}" y="${boxY}" width="${bw}" height="${badgeH}" rx="6" fill="${palette.cardBg}" stroke="${color}" stroke-width="${ref.isHead ? 2 : 1.5}" />`
      );
      parts.push(`<circle cx="${anchorX + 9}" cy="${centerY}" r="3" fill="${color}" />`);
      parts.push(
        `<text x="${anchorX + 17}" y="${centerY + 4}" font-size="12" font-weight="${ref.isHead ? 600 : 500}" font-family="${fontMono}" fill="${palette.text}">${escapeHtml(ref.name)}</text>`
      );
    }
    parts.push('</g>');

    if (headBox) {
      const bxRight = anchorX + bw;
      parts.push(`<g class="gitgraph-head" data-head-x="${headBox.x}" data-head-y="${headBox.y}">`);
      parts.push(
        `<line x1="${headBox.x}" y1="${centerY}" x2="${bxRight + 4}" y2="${centerY}" stroke="${palette.text}" stroke-width="1.5" />`
      );
      parts.push(
        `<path d="M ${bxRight + 6} ${centerY - 3.5} L ${bxRight + 1} ${centerY} L ${bxRight + 6} ${centerY + 3.5} Z" fill="${palette.text}" />`
      );
      parts.push(
        `<rect x="${headBox.x}" y="${headBox.y}" width="${headBox.w}" height="${headBox.h}" rx="4" fill="${palette.headBg}" />`
      );
      parts.push(
        `<text x="${headBox.x + headBox.w / 2}" y="${centerY + 4}" text-anchor="middle" font-size="12" font-weight="600" font-family="${fontMono}" fill="${palette.headText}">HEAD</text>`
      );
      parts.push('</g>');
    }
  }
  parts.push('</g>');

  // 4. コミットノード & ID & タグ
  parts.push('<g class="gitgraph-commits">');
  for (const n of nodes) {
    const isMerge = n.parents.length >= 2;
    const fill = getTrackColor(palette, n.track);
    const opacity = n.orphan ? '0.42' : '1';
    const r = 9;

    parts.push(
      `<g class="gitgraph-commit" data-commit-id="${escapeHtml(n.id)}" data-orphan="${n.orphan ? '1' : '0'}" data-cx="${n.x}" data-cy="${n.y}" opacity="${opacity}">`
    );
    parts.push(`<circle cx="${n.x}" cy="${n.y}" r="${r + 3}" fill="${palette.canvasBg}" />`);

    if (n.orphan) {
      parts.push(
        `<circle cx="${n.x}" cy="${n.y}" r="${r}" fill="${palette.cardBg}" stroke="${fill}" stroke-width="2" stroke-dasharray="3 2" />`
      );
    } else if (isMerge) {
      parts.push(`<circle cx="${n.x}" cy="${n.y}" r="${r}" fill="${palette.cardBg}" stroke="${fill}" stroke-width="2.5" />`);
      parts.push(`<circle cx="${n.x}" cy="${n.y}" r="4.2" fill="${fill}" />`);
    } else if (n.kind === 'HIGHLIGHT') {
      parts.push(
        `<circle cx="${n.x}" cy="${n.y}" r="${r + 2}" fill="${palette.cardBg}" stroke="${palette.highlightRing}" stroke-width="2.5" />`
      );
      parts.push(`<circle cx="${n.x}" cy="${n.y}" r="${r - 2}" fill="${fill}" />`);
    } else if (n.kind === 'REVERSE') {
      parts.push(`<circle cx="${n.x}" cy="${n.y}" r="${r}" fill="${palette.cardBg}" stroke="${fill}" stroke-width="2.2" />`);
      parts.push(
        `<path d="M ${n.x - 3.5} ${n.y - 3.5} L ${n.x + 3.5} ${n.y + 3.5} M ${n.x + 3.5} ${n.y - 3.5} L ${n.x - 3.5} ${n.y + 3.5}" stroke="${fill}" stroke-width="1.8" stroke-linecap="round" />`
      );
    } else {
      parts.push(`<circle cx="${n.x}" cy="${n.y}" r="${r}" fill="${fill}" />`);
    }

    if (options.showCommitId) {
      parts.push(
        `<text class="gitgraph-commit-id" x="${n.x}" y="${n.y + 23}" text-anchor="middle" font-size="12" font-family="${fontMono}" fill="${palette.mutedText}">${escapeHtml(n.id)}</text>`
      );
    }

    const tags = st.tags[n.id] || [];
    tags.forEach((tagName, tIdx) => {
      const tw = estimateBadgeWidth(tagName, 20);
      const tx = n.x - tw / 2;
      const ty = n.y - 36 - tIdx * 24;
      const tagKey = `${n.id}:${tagName}`;
      parts.push(`<g class="gitgraph-tag-badge" data-tag-key="${escapeHtml(tagKey)}">`);
      parts.push(
        `<line x1="${n.x}" y1="${ty + 20}" x2="${n.x}" y2="${n.y - 12}" stroke="${palette.mutedText}" stroke-width="1.2" stroke-dasharray="2 2" />`
      );
      parts.push(
        `<rect x="${tx}" y="${ty}" width="${tw}" height="20" rx="3" fill="${palette.tagBg}" stroke="${palette.tagBorder}" stroke-width="1.2" />`
      );
      parts.push(
        `<text class="gitgraph-tag" x="${n.x}" y="${ty + 14}" text-anchor="middle" font-size="12" font-family="${fontMono}" fill="${palette.tagText}">${escapeHtml(tagName)}</text>`
      );
      parts.push('</g>');
    });

    parts.push('</g>');
  }
  parts.push('</g>');

  parts.push('</g></svg>');
  return parts.join('\n');
}

export function computeGitGraphLayoutHints(
  states: GitGraphState[],
  options: GitGraphDisplayOptions,
  palette: GitGraphPalette,
  showOrphans = true
): GitGraphLayoutHints {
  const fixedTracks = new Set<number>();
  const trackMeta = new Map<number, { lastSeen: number; lastUpdated: number; firstSeen: number }>();
  const prevTipByTrack = new Map<number, string>();
  let minWidth = 320;
  let minHeight = 120;

  states.forEach((st, stepIdx) => {
    const reachable = computeReachableCommits(st);
    const commits = showOrphans ? st.commits : st.commits.filter(c => reachable.has(c.id));
    for (const c of commits) {
      fixedTracks.add(c.track);
      if (!trackMeta.has(c.track)) {
        trackMeta.set(c.track, { lastSeen: -1, lastUpdated: -1, firstSeen: stepIdx });
      }
    }
    for (const [bName, tipId] of Object.entries(st.branches)) {
      const tr = st.branchTrack[bName];
      if (tr === undefined) continue;
      fixedTracks.add(tr);
      const prevTip = prevTipByTrack.get(tr);
      const changed = prevTip !== tipId;
      prevTipByTrack.set(tr, tipId);
      const prev = trackMeta.get(tr);
      if (!prev) {
        trackMeta.set(tr, { lastSeen: stepIdx, lastUpdated: stepIdx, firstSeen: stepIdx });
      } else {
        if (stepIdx > prev.lastSeen) prev.lastSeen = stepIdx;
        if (changed && stepIdx > prev.lastUpdated) prev.lastUpdated = stepIdx;
        if (stepIdx < prev.firstSeen) prev.firstSeen = stepIdx;
      }
    }
  });

  // 一番最後まで残るブランチを上へ配置する（同率時は最終更新が新しい順 → 初回登場順）
  const fixedTracksArr = [...fixedTracks].sort((a, b) => {
    const ma = trackMeta.get(a) || { lastSeen: -1, lastUpdated: -1, firstSeen: Number.MAX_SAFE_INTEGER };
    const mb = trackMeta.get(b) || { lastSeen: -1, lastUpdated: -1, firstSeen: Number.MAX_SAFE_INTEGER };
    if (ma.lastSeen !== mb.lastSeen) return mb.lastSeen - ma.lastSeen;
    if (ma.lastUpdated !== mb.lastUpdated) return mb.lastUpdated - ma.lastUpdated;
    if (ma.firstSeen !== mb.firstSeen) return ma.firstSeen - mb.firstSeen;
    return a - b;
  });
  const trackHints: GitGraphLayoutHints = { fixedTracks: fixedTracksArr };

  for (const st of states) {
    const svg = renderGitGraphSvg(st, options, palette, showOrphans, trackHints);
    const wMatch = /\bwidth="(\d+)"/.exec(svg);
    const hMatch = /\bheight="(\d+)"/.exec(svg);
    if (wMatch) minWidth = Math.max(minWidth, parseInt(wMatch[1], 10));
    if (hMatch) minHeight = Math.max(minHeight, parseInt(hMatch[1], 10));
  }

  return { fixedTracks: fixedTracksArr, minWidth, minHeight };
}

