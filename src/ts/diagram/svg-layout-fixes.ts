// @ts-nocheck
import { state } from '../ui/state';
import { getDiagramSpec } from './mermaid-config';
import { createSvgElement } from './svg-postprocess';

// transform="translate(x, y)" から座標を読み取る
function parseTranslate(transformStr) {
  const m = /translate\(\s*([-\d.]+)(?:[\s,]+([-\d.]+))?\s*\)/.exec(transformStr || '');
  if (!m) return null;
  return { x: parseFloat(m[1]), y: parseFloat(m[2] || '0') };
}

// ポリライン形式の path d ("M x,y L x,y ...") を点配列に変換（曲線コマンドがある場合は null）
function parsePolylinePoints(d) {
  if (!d || /[CQSTA]/i.test(d)) return null;
  const pts = [];
  const re = /([ML])\s*([-\d.]+)[\s,]+([-\d.]+)/gi;
  let m;
  while ((m = re.exec(d)) !== null) {
    pts.push({ cmd: m[1].toUpperCase(), x: parseFloat(m[2]), y: parseFloat(m[3]) });
  }
  return pts.length >= 2 ? pts : null;
}

function serializePolylinePoints(pts) {
  return pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x},${p.y}`).join('');
}

// #6: ひし形（判断ノード）から出る分岐ラベル（はい・いいえ等）を左右の肩の同じ高さに揃える
export function alignDecisionEdgeLabels(svg) {
  const diamonds = [];
  svg.querySelectorAll('g.node').forEach(node => {
    const poly = node.querySelector('polygon');
    const tr = parseTranslate(node.getAttribute('transform'));
    if (!poly || !tr) return;
    const rawPts = (poly.getAttribute('points') || '').trim().split(/\s+/).map(p => {
      const [px, py] = p.split(',').map(Number);
      return { x: px, y: py };
    }).filter(p => !Number.isNaN(p.x) && !Number.isNaN(p.y));
    if (rawPts.length !== 4) return;
    const xs = rawPts.map(p => p.x);
    const ys = rawPts.map(p => p.y);
    const minX = Math.min(...xs), maxX = Math.max(...xs);
    const minY = Math.min(...ys), maxY = Math.max(...ys);
    const w = maxX - minX, h = maxY - minY;
    // Mermaid のひし形はポリゴンの下端を原点 y=0、上端を -h として配置され、translate(cx, cy) される。
    // 実際の中心と幅高さをチェック（菱形は幅と高さが近く、平行四辺形は上下辺が水平）
    const topYs = ys.filter(y => Math.abs(y - minY) < 1);
    if (topYs.length > 1 || w < 20 || h < 20) return;
    const polyTr = parseTranslate(poly.getAttribute('transform')) || { x: 0, y: 0 };
    const cx = tr.x + polyTr.x + (minX + maxX) / 2;
    const cy = tr.y + polyTr.y + (minY + maxY) / 2;
    diamonds.push({
      cx,
      cy,
      hw: w / 2,
      hh: h / 2,
      bottom: tr.y + polyTr.y + maxY
    });
  });
  if (!diamonds.length) return;

  const edgePaths = Array.from(svg.querySelectorAll('path.flowchart-link'));
  const edgeLabels = Array.from(svg.querySelectorAll('g.edgeLabel'));
  if (!edgePaths.length || edgePaths.length !== edgeLabels.length) return;

  diamonds.forEach(d => {
    const branches = [];
    edgePaths.forEach((path, idx) => {
      const labelEl = edgeLabels[idx];
      if (!labelEl || !labelEl.textContent.trim()) return;
      const pts = parsePolylinePoints(path.getAttribute('d'));
      const labelTr = parseTranslate(labelEl.getAttribute('transform'));
      if (!pts || !labelTr) return;

      const start = pts[0];
      const inDiamond = Math.abs(start.x - d.cx) <= d.hw + 8 && start.y >= d.cy - 8 && start.y <= d.bottom + 8;
      if (!inDiamond) return;

      // 最初の垂直区間（x が連続して等しく、下に降りる区間）を探し、同 x の終端まで伸ばす
      let vertSeg = null;
      for (let i = 0; i < pts.length - 1; i++) {
        if (Math.abs(pts[i].x - pts[i + 1].x) < 1 && pts[i + 1].y > pts[i].y + 8) {
          const vx = pts[i].x;
          const y1 = pts[i].y;
          let y2 = pts[i + 1].y;
          for (let j = i + 2; j < pts.length; j++) {
            if (Math.abs(pts[j].x - vx) < 1 && pts[j].y >= y2) {
              y2 = pts[j].y;
            } else {
              break;
            }
          }
          vertSeg = { x: vx, y1, y2 };
          break;
        }
      }
      if (!vertSeg) return;
      branches.push({ labelEl, labelTr, vertSeg });
    });

    if (branches.length < 2) return;
    // 全分岐の垂直区間に共通して収まる高さ（ひし形の肩の下あたり）を決める
    const minValidY = Math.max(...branches.map(b => b.vertSeg.y1)) + 20;
    const maxValidY = Math.min(...branches.map(b => b.vertSeg.y2)) - 16;
    if (minValidY > maxValidY) return;
    const targetY = Math.min(Math.max(d.bottom + 8, minValidY), maxValidY);
    branches.forEach(b => {
      b.labelEl.setAttribute('transform', `translate(${b.vertSeg.x}, ${targetY})`);
    });
  });
}

// #8: サブグラフ（cluster）上辺の枠線・タイトルに沿って水平移動する矢印を枠線の外（上）へ逃がす
export function avoidClusterHeaderOverlap(svg) {
  const clusters = Array.from(svg.querySelectorAll('g.cluster')).map(c => {
    const rect = c.querySelector('rect');
    if (!rect) return null;
    return {
      x: parseFloat(rect.getAttribute('x') || '0'),
      y: parseFloat(rect.getAttribute('y') || '0'),
      w: parseFloat(rect.getAttribute('width') || '0'),
      h: parseFloat(rect.getAttribute('height') || '0')
    };
  }).filter(Boolean);
  if (!clusters.length) return;

  svg.querySelectorAll('path.flowchart-link').forEach(path => {
    const pts = parsePolylinePoints(path.getAttribute('d'));
    if (!pts || pts.length < 4) return;
    let changed = false;

    clusters.forEach(c => {
      for (let i = 1; i < pts.length - 1; i++) {
        const prev = pts[i - 1];
        const curr = pts[i];
        const next = pts[i + 1];
        // クラスター上端 y に沿って水平に走っている区間を検出
        const onTopBorder = Math.abs(curr.y - c.y) <= 4 && Math.abs(next.y - c.y) <= 4 && Math.abs(curr.x - next.x) > 4;
        const entersClusterX = (curr.x >= c.x - 20 && curr.x <= c.x + c.w + 20) || (next.x >= c.x - 20 && next.x <= c.x + c.w + 20);
        if (onTopBorder && entersClusterX) {
          const safeY = Math.max(prev.y + 6, c.y - 16);
          if (safeY < curr.y - 2) {
            curr.y = safeY;
            next.y = safeY;
            changed = true;
          }
        }
      }
    });

    if (changed) {
      path.setAttribute('d', serializePolylinePoints(pts));
    }
  });
}

// #8 & #9: サブグラフタイトルを左上のピル型ヘッダーに整理し、枠線・矢印との衝突を防ぐ
export function polishClusterHeaders(svg, isVisualMode, spec) {
  const isDark = state.appearance === 'dark';
  const pillBg = isDark ? '#1E293B' : '#FFFFFF';
  const pillBorder = spec.clusterBorder || (isDark ? '#475569' : '#CBD5E1');
  const pillText = spec.nodeText || (isDark ? '#F1F5F9' : '#0F172A');

  svg.querySelectorAll('g.cluster').forEach(cluster => {
    const rect = cluster.querySelector('rect.outer') || cluster.querySelector('rect');
    const labelGroup = cluster.querySelector('.cluster-label');
    const fo = labelGroup && labelGroup.querySelector('foreignObject');
    if (!rect || !labelGroup || !fo) return;

    const rx = parseFloat(rect.getAttribute('x') || '0');
    const ry = parseFloat(rect.getAttribute('y') || '0');
    const foW = parseFloat(fo.getAttribute('width') || '60');
    const foH = parseFloat(fo.getAttribute('height') || '20');

    // 左上角（枠線上）に配置して中央を通る矢印から離す
    const padX = 14;
    const badgeX = rx + 14;
    const badgeY = ry - foH / 2 - 1;
    labelGroup.setAttribute('transform', `translate(${badgeX}, ${badgeY})`);

    if (isVisualMode && !labelGroup.querySelector('.vs-cluster-pill-bg')) {
      const pillRect = createSvgElement('rect', {
        class: 'vs-cluster-pill-bg',
        x: -padX / 2,
        y: -2,
        width: foW + padX,
        height: foH + 4,
        rx: (foH + 4) / 2,
        ry: (foH + 4) / 2
      });
      pillRect.style.setProperty('fill', pillBg, 'important');
      pillRect.style.setProperty('stroke', pillBorder, 'important');
      pillRect.style.setProperty('stroke-width', '1.5px', 'important');
      labelGroup.insertBefore(pillRect, labelGroup.firstChild);
    }

    fo.querySelectorAll('div, span, p').forEach(el => {
      el.style.setProperty('color', pillText, 'important');
      el.style.setProperty('font-weight', '700', 'important');
      el.style.setProperty('font-size', '12px', 'important');
      el.style.setProperty('line-height', `${foH}px`, 'important');
      el.style.setProperty('text-align', 'center', 'important');
    });
  });
}

// 色（#RRGGBB または rgb(r, g, b)）の相対輝度（0〜1）。読めない形式は null
function relativeLuminance(color) {
  if (!color) return null;
  let rgb = null;
  const hex = /^#([0-9a-f]{6})$/i.exec(color.trim());
  if (hex) {
    const v = parseInt(hex[1], 16);
    rgb = [(v >> 16) & 255, (v >> 8) & 255, v & 255];
  } else {
    const m = color.match(/[\d.]+/g);
    if (/^rgb/i.test(color.trim()) && m && m.length >= 3) rgb = m.slice(0, 3).map(Number);
  }
  if (!rgb) return null;
  const lin = c => { const s = c / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * lin(rgb[0]) + 0.7152 * lin(rgb[1]) + 0.0722 * lin(rgb[2]);
}

// #7 & #9: 円グラフの視認性向上（文字サイズ拡大＋Visual モードのドーナツインフォグラフィック化）
export function enhancePieChart(svg, isVisualMode, spec) {
  const isDark = state.appearance === 'dark';
  const titleEl = svg.querySelector('text.pieTitleText');
  if (titleEl) {
    titleEl.style.setProperty('font-size', '26px', 'important');
    titleEl.style.setProperty('font-weight', '800', 'important');
    titleEl.style.setProperty('letter-spacing', '-0.01em', 'important');
    const curY = parseFloat(titleEl.getAttribute('y') || '-200');
    titleEl.setAttribute('y', String(curY - 12));
  }

  const slices = Array.from(svg.querySelectorAll('path.pieCircle'));
  const sliceTexts = Array.from(svg.querySelectorAll('text.slice'));
  const outerCircle = svg.querySelector('circle.pieOuterCircle');
  const legends = Array.from(svg.querySelectorAll('g.legend'));

  // パーセンテージ文字を拡大・太字化し、中心からの距離をドーナツ帯の中央に揃える
  sliceTexts.forEach(t => {
    t.style.setProperty('font-size', '22px', 'important');
    t.style.setProperty('font-weight', '800', 'important');
    t.style.setProperty('font-variant-numeric', 'tabular-nums', 'important');
    const tr = parseTranslate(t.getAttribute('transform'));
    if (tr && isVisualMode) {
      const dist = Math.hypot(tr.x, tr.y);
      if (dist > 10) {
        const targetR = 132;
        const scale = targetR / dist;
        t.setAttribute('transform', `translate(${(tr.x * scale).toFixed(2)}, ${(tr.y * scale).toFixed(2)})`);
      }
    }
  });

  // 凡例を角丸ピル＆大きい文字＆ゆったり行間に
  const legendCount = legends.length;
  const lineStep = 30;
  const startY = -((legendCount - 1) * lineStep) / 2;
  legends.forEach((g, idx) => {
    const tr = parseTranslate(g.getAttribute('transform'));
    const lx = tr ? tr.x : 216;
    g.setAttribute('transform', `translate(${lx}, ${startY + idx * lineStep})`);
    const rect = g.querySelector('rect');
    if (rect) {
      rect.setAttribute('width', '20');
      rect.setAttribute('height', '20');
      rect.setAttribute('rx', '6');
      rect.setAttribute('ry', '6');
      rect.setAttribute('y', '-2');
      // 色見本に輪郭を付け、淡い色でも背景に溶けないようにする（#150）。輪郭は、塗りと同じ色相の濃い色
      const swatch = rect.style.fill || rect.getAttribute('fill');
      if (isVisualMode && swatch) {
        rect.style.setProperty('stroke', `color-mix(in oklab, ${swatch} 72%, ${isDark ? '#FFFFFF' : '#1E293B'})`, 'important');
        rect.style.setProperty('stroke-width', '1.5px', 'important');
      } else {
        rect.style.setProperty('stroke-width', '0', 'important');
      }
    }
    const text = g.querySelector('text');
    if (text) {
      text.setAttribute('x', '28');
      text.setAttribute('y', '13');
      text.style.setProperty('font-size', '19px', 'important');
      text.style.setProperty('font-weight', '600', 'important');
    }
  });

  // Light では、暗い扇（Circles の赤・緑など）の上の文字だけ白にする（#150）。明るい扇は濃い文字のまま
  if (isVisualMode && !isDark) {
    slices.forEach((p, i) => {
      const text = sliceTexts[i];
      const lum = relativeLuminance(p.style.fill || p.getAttribute('fill'));
      if (text && lum !== null && lum < 0.3) text.style.setProperty('fill', '#FFFFFF', 'important');
    });
  }

  if (isVisualMode) {
    const holeFill = isDark ? '#1E293B' : '#FFFFFF';
    slices.forEach(p => {
      p.style.setProperty('stroke', holeFill, 'important');
      p.style.setProperty('stroke-width', '3.5px', 'important');
      p.style.setProperty('stroke-linejoin', 'round', 'important');
    });
    if (outerCircle) {
      outerCircle.style.setProperty('stroke', spec.clusterBorder || '#CBD5E1', 'important');
      outerCircle.style.setProperty('stroke-width', '1.5px', 'important');
      outerCircle.style.setProperty('opacity', '0.5', 'important');
    }
    // 中央にドーナツホールを追加（Mermaid の円は中央の <g> 内で (0,0) 中心。ラベルの背面に置く）
    const lastSlice = slices[slices.length - 1];
    if (lastSlice && !lastSlice.parentElement.querySelector('.vs-pie-donut-hole')) {
      const hole = createSvgElement('circle', {
        class: 'vs-pie-donut-hole',
        cx: 0,
        cy: 0,
        r: 76
      });
      hole.style.setProperty('fill', holeFill, 'important');
      const innerRing = createSvgElement('circle', {
        class: 'vs-pie-donut-ring',
        cx: 0,
        cy: 0,
        r: 76
      });
      innerRing.style.setProperty('fill', 'none', 'important');
      innerRing.style.setProperty('stroke', spec.clusterBorder || '#CBD5E1', 'important');
      innerRing.style.setProperty('stroke-width', '1.5px', 'important');
      innerRing.style.setProperty('opacity', '0.45', 'important');
      lastSlice.after(hole, innerRing);
    }
  }

  // 文字と凡例を拡大したぶん、viewBox に余裕を持たせる
  const vb = svg.viewBox && svg.viewBox.baseVal;
  if (vb && vb.width > 0) {
    svg.setAttribute('viewBox', `${vb.x - 10} ${vb.y - 16} ${vb.width + 44} ${vb.height + 24}`);
  }
}

// ガントチャートの読みやすさ（Visualモード。DD-MERMAID-048, #149）。
// 要素の大きさは計測できない（DOM に入れる前の処理のため）ので、属性の座標と文字数から判断する
export function enhanceGantt(svg) {
  const title = svg.querySelector('text.titleText');
  if (title) {
    title.style.setProperty('font-size', '21px', 'important');
    title.style.setProperty('font-weight', '800', 'important');
  }
  // 縦の罫線は、バーと文字より後ろに引いて見えるよう薄くする
  svg.querySelectorAll('g.grid .tick line').forEach(line => {
    line.style.setProperty('stroke-opacity', '0.28', 'important');
  });
  // 軸の日付は Mermaid の既定で 10px。区分名・作業名（15px）との差を縮める
  const TICK_FONT = 12.5;
  const ticks = Array.from(svg.querySelectorAll('g.grid .tick')).map(tick => {
    const tr = parseTranslate(tick.getAttribute('transform'));
    const text = tick.querySelector('text');
    if (!tr || !text) return null;
    text.style.setProperty('font-size', `${TICK_FONT}px`, 'important');
    // 半角は 0.6 文字ぶん、全角は 1 文字ぶんの幅として見積もる
    const width = Array.from(text.textContent.trim()).reduce((sum, ch) => sum + (/[ -~]/.test(ch) ? 0.6 : 1), 0) * TICK_FONT;
    return { x: tr.x, width, text };
  }).filter(Boolean);
  // 隣の日付と重なる日付は隠す。期間の終わりの日付を残すため、右から順に確かめる（右端の 01/31 と 02/01 の重なり）
  let kept = null;
  for (let i = ticks.length - 1; i >= 0; i--) {
    const t = ticks[i];
    if (kept && t.x + t.width / 2 + 6 > kept.x - kept.width / 2) {
      t.text.style.setProperty('display', 'none', 'important');
    } else {
      kept = t;
    }
  }
  // マイルストーンの名前は、ひし形の左に置かれる。ひし形に接しないよう少し離す
  svg.querySelectorAll('text.milestoneText.taskTextOutsideLeft').forEach(text => {
    const x = parseFloat(text.getAttribute('x'));
    if (Number.isFinite(x)) text.setAttribute('x', String(x - 8));
  });
}

// ユーザージャーニーの読みやすさ（Visualモード。DD-MERMAID-048, #149）。区分と作業の名前は foreignObject の中の div で、
// テーマの文字の大きさ（13px）のまま。箱を大きくした設定（mermaid-config）に合わせて、文字も大きくする
export function enhanceJourney(svg) {
  svg.querySelectorAll('foreignObject div').forEach(div => {
    div.style.setProperty('font-size', div.closest('.journey-section') ? '18px' : '17px', 'important');
    div.style.setProperty('font-weight', div.closest('.journey-section') ? '700' : '600', 'important');
    div.style.setProperty('line-height', '1.3', 'important');
  });
  svg.querySelectorAll('text.legend').forEach(text => {
    text.style.setProperty('font-size', '15px', 'important');
  });
}

// 4 象限チャートの点の名前を、点の右上に寄せる（DD-MERMAID-049, #151）。Mermaid の既定は点の真下・中央で、文字が点に重なって欠ける。
// 右端の近くの点は、図の外にはみ出さないよう左上に置く。位置は属性の座標と、文字数から見積もった幅で決める
export function enhanceQuadrantChart(svg) {
  const vb = svg.viewBox && svg.viewBox.baseVal;
  const FONT = 14;
  svg.querySelectorAll('g.data-point').forEach(point => {
    const circle = point.querySelector('circle');
    const text = point.querySelector('text');
    if (!circle || !text) return;
    const cx = parseFloat(circle.getAttribute('cx'));
    const cy = parseFloat(circle.getAttribute('cy'));
    const r = parseFloat(circle.getAttribute('r')) || 5;
    if (!Number.isFinite(cx) || !Number.isFinite(cy)) return;
    const width = Array.from(text.textContent.trim()).reduce((sum, ch) => sum + (/[ -~]/.test(ch) ? 0.6 : 1), 0) * FONT;
    const toLeft = !!vb && vb.width > 0 && cx + r + 6 + width > vb.x + vb.width - 8;
    const x = toLeft ? cx - r - 6 : cx + r + 6;
    const y = cy - r - 3;
    if (text.hasAttribute('transform')) {
      text.setAttribute('transform', `translate(${x}, ${y})`);
      text.setAttribute('x', '0');
      text.setAttribute('y', '0');
    } else {
      text.setAttribute('x', String(x));
      text.setAttribute('y', String(y));
    }
    text.setAttribute('text-anchor', toLeft ? 'end' : 'start');
    text.setAttribute('dominant-baseline', 'auto');
    text.style.setProperty('font-size', `${FONT}px`, 'important');
    text.style.setProperty('font-weight', '600', 'important');
  });
}

// 要素の属性から SVG 矩形を推定する（DOM 挿入前のオフスクリーン SVG でも動作。rect/path/polygon/circle/foreignObject 対応）
function estimateElementRect(el) {
  const tr = parseTranslate(el.getAttribute('transform')) || { x: 0, y: 0 };
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  const include = (x1, y1, x2, y2) => {
    if (!Number.isFinite(x1) || !Number.isFinite(y1) || !Number.isFinite(x2) || !Number.isFinite(y2)) return;
    if (x2 <= x1 || y2 <= y1) return;
    minX = Math.min(minX, x1);
    maxX = Math.max(maxX, x2);
    minY = Math.min(minY, y1);
    maxY = Math.max(maxY, y2);
  };

  el.querySelectorAll('rect').forEach(rect => {
    const rw = parseFloat(rect.getAttribute('width') || '0');
    const rh = parseFloat(rect.getAttribute('height') || '0');
    if (rw > 0 && rh > 0) {
      const rx = parseFloat(rect.getAttribute('x') || '0');
      const ry = parseFloat(rect.getAttribute('y') || '0');
      const rtr = parseTranslate(rect.getAttribute('transform')) || { x: 0, y: 0 };
      include(tr.x + rtr.x + rx, tr.y + rtr.y + ry, tr.x + rtr.x + rx + rw, tr.y + rtr.y + ry + rh);
    }
  });

  el.querySelectorAll('polygon').forEach(poly => {
    const pts = (poly.getAttribute('points') || '').trim().split(/\s+/).map(p => {
      const [px, py] = p.split(',').map(Number);
      return { x: px, y: py };
    }).filter(p => Number.isFinite(p.x) && Number.isFinite(p.y));
    if (pts.length >= 3) {
      const polyTr = parseTranslate(poly.getAttribute('transform')) || { x: 0, y: 0 };
      const xs = pts.map(p => p.x);
      const ys = pts.map(p => p.y);
      include(
        tr.x + polyTr.x + Math.min(...xs),
        tr.y + polyTr.y + Math.min(...ys),
        tr.x + polyTr.x + Math.max(...xs),
        tr.y + polyTr.y + Math.max(...ys)
      );
    }
  });

  el.querySelectorAll('circle').forEach(circle => {
    const r = parseFloat(circle.getAttribute('r') || '0');
    if (r > 0) {
      const ccx = parseFloat(circle.getAttribute('cx') || '0');
      const ccy = parseFloat(circle.getAttribute('cy') || '0');
      include(tr.x + ccx - r, tr.y + ccy - r, tr.x + ccx + r, tr.y + ccy + r);
    }
  });

  el.querySelectorAll('path').forEach(p => {
    const pr = getPathXRange(p.getAttribute('d'));
    if (pr && pr.maxX > pr.minX && pr.maxY > pr.minY) {
      const ptr = parseTranslate(p.getAttribute('transform')) || { x: 0, y: 0 };
      include(tr.x + ptr.x + pr.minX, tr.y + ptr.y + pr.minY, tr.x + ptr.x + pr.maxX, tr.y + ptr.y + pr.maxY);
    }
  });

  if (Number.isFinite(minX)) {
    const w = maxX - minX;
    const h = maxY - minY;
    return { x: minX, y: minY, w, h, cx: minX + w / 2, cy: minY + h / 2, tr };
  }

  const fo = el.querySelector('foreignObject');
  if (fo) {
    const fw = parseFloat(fo.getAttribute('width') || '0');
    const fh = parseFloat(fo.getAttribute('height') || '0');
    if (fw > 0 && fh > 0) {
      const fx = parseFloat(fo.getAttribute('x') || String(-fw / 2));
      const fy = parseFloat(fo.getAttribute('y') || String(-fh / 2));
      return { x: tr.x + fx, y: tr.y + fy, w: fw, h: fh, cx: tr.x + fx + fw / 2, cy: tr.y + fy + fh / 2, tr };
    }
  }
  const text = (el.textContent || '').trim();
  if (!text) return null;
  const estW = Math.max(24, Array.from(text).reduce((s, ch) => s + (/[ -~]/.test(ch) ? 7.5 : 13), 0) + 12);
  const estH = 22;
  return { x: tr.x - estW / 2, y: tr.y - estH / 2, w: estW, h: estH, cx: tr.x, cy: tr.y, tr };
}

function expandViewBoxToInclude(svg, minX, minY, maxX, maxY, pad = 16) {
  const vb = svg.viewBox && svg.viewBox.baseVal;
  if (!vb || vb.width <= 0 || vb.height <= 0) return;
  const newMinX = Math.min(vb.x, minX - pad);
  const newMinY = Math.min(vb.y, minY - pad);
  const newMaxX = Math.max(vb.x + vb.width, maxX + pad);
  const newMaxY = Math.max(vb.y + vb.height, maxY + pad);
  if (newMinX < vb.x || newMinY < vb.y || newMaxX > vb.x + vb.width || newMaxY > vb.y + vb.height) {
    svg.setAttribute('viewBox', `${Math.floor(newMinX)} ${Math.floor(newMinY)} ${Math.ceil(newMaxX - newMinX)} ${Math.ceil(newMaxY - newMinY)}`);
  }
}

// #623: 4 図種共通のエッジラベル衝突回避（ラベル同士およびラベル vs ノードの重なりを反復押し出しで解消）
export function resolveMermaidEdgeLabelCollisions(svg) {
  const labelEls = Array.from(svg.querySelectorAll('g.edgeLabel')).filter(l => (l.textContent || '').trim().length > 0);
  if (labelEls.length === 0) return;

  const labels = labelEls.map(el => {
    const r = estimateElementRect(el);
    if (!r || r.w < 2 || r.h < 2) return null;
    const innerLabel = el.querySelector('g.label');
    const innerTr = innerLabel ? (parseTranslate(innerLabel.getAttribute('transform')) || { x: 0, y: 0 }) : { x: 0, y: 0 };
    const fo = el.querySelector('foreignObject');
    let w = r.w;
    let h = r.h;
    if (fo) {
      const fw = parseFloat(fo.getAttribute('width') || '0');
      const fh = parseFloat(fo.getAttribute('height') || '0');
      if (fw > 0 && fh > 0) {
        w = fw + 6;
        h = fh + 4;
      }
    }
    const cx = r.tr.x + innerTr.x + w / 2 - (fo ? w / 2 : 0);
    const cy = r.tr.y + innerTr.y + h / 2 - (fo ? h / 2 : 0);
    return { el, cx: r.tr.x, cy: r.tr.y, origX: r.tr.x, origY: r.tr.y, w, h, _dbg: { cx, cy } };
  }).filter(Boolean);

  if (labels.length === 0) return;

  const nodeEls = Array.from(svg.querySelectorAll('g.node, g.statediagram-state:not(.statediagram-cluster)'));
  const nodes = nodeEls
    .filter((n, idx, arr) => !arr.some((o, j) => j !== idx && o.contains(n)))
    .map(n => estimateElementRect(n))
    .filter(r => r && r.w > 4 && r.h > 4);

  const gap = 6;
  let anyMoved = false;
  for (let iter = 0; iter < 12; iter++) {
    let moved = false;
    // 1. ラベル同士の衝突解消
    for (let i = 0; i < labels.length; i++) {
      for (let j = i + 1; j < labels.length; j++) {
        const a = labels[i];
        const b = labels[j];
        const dx = b.cx - a.cx;
        const dy = b.cy - a.cy;
        const minDx = (a.w + b.w) / 2 + gap;
        const minDy = (a.h + b.h) / 2 + gap;
        if (Math.abs(dx) < minDx && Math.abs(dy) < minDy) {
          const pushX = minDx - Math.abs(dx);
          const pushY = minDy - Math.abs(dy);
          if (pushY <= pushX * 1.25) {
            const sign = dy === 0 ? 1 : (dy > 0 ? 1 : -1);
            const delta = Math.ceil(pushY / 2);
            a.cy -= sign * delta;
            b.cy += sign * delta;
          } else {
            const sign = dx === 0 ? 1 : (dx > 0 ? 1 : -1);
            const delta = Math.ceil(pushX / 2);
            a.cx -= sign * delta;
            b.cx += sign * delta;
          }
          moved = true;
          anyMoved = true;
        }
      }
    }
    // 2. ラベルとノード本体の衝突解消
    for (const a of labels) {
      for (const n of nodes) {
        const dx = a.cx - n.cx;
        const dy = a.cy - n.cy;
        const minDx = (a.w + n.w) / 2 + gap;
        const minDy = (a.h + n.h) / 2 + gap;
        if (Math.abs(dx) < minDx && Math.abs(dy) < minDy) {
          const pushX = minDx - Math.abs(dx);
          const pushY = minDy - Math.abs(dy);
          if (pushY <= pushX) {
            a.cy += (dy >= 0 ? 1 : -1) * Math.ceil(pushY);
          } else {
            a.cx += (dx >= 0 ? 1 : -1) * Math.ceil(pushX);
          }
          moved = true;
          anyMoved = true;
        }
      }
    }
    if (!moved) break;
  }

  if (!anyMoved) return;
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const l of labels) {
    if (Math.abs(l.cx - l.origX) > 0.5 || Math.abs(l.cy - l.origY) > 0.5) {
      l.el.setAttribute('transform', `translate(${Math.round(l.cx * 10) / 10}, ${Math.round(l.cy * 10) / 10})`);
      minX = Math.min(minX, l.cx - l.w / 2);
      minY = Math.min(minY, l.cy - l.h / 2);
      maxX = Math.max(maxX, l.cx + l.w / 2);
      maxY = Math.max(maxY, l.cy + l.h / 2);
    }
  }
  if (Number.isFinite(minX)) {
    expandViewBoxToInclude(svg, minX, minY, maxX, maxY, 16);
  }
}

// #623: State 図のノート（g.statediagram-note / g.note）とノード・他ノートの重なりを解消する
export function resolveStateNoteCollisions(svg) {
  const noteEls = Array.from(svg.querySelectorAll('g.statediagram-note, g.note'));
  if (noteEls.length === 0) return;

  const notes = noteEls.map(el => {
    const r = estimateElementRect(el);
    return r ? { el, cx: r.cx, cy: r.cy, x: r.x, y: r.y, w: r.w, h: r.h, origTr: r.tr, dx: 0, dy: 0 } : null;
  }).filter(Boolean);
  if (notes.length === 0) return;

  const nodeEls = Array.from(svg.querySelectorAll('g.node:not(.statediagram-note):not(.note), g.statediagram-state:not(.statediagram-cluster)'));
  const obstacles = nodeEls
    .filter((n, idx, arr) => !arr.some((o, j) => j !== idx && o.contains(n)))
    .map(n => estimateElementRect(n))
    .filter(Boolean);

  const gap = 10;
  let anyMoved = false;
  for (let iter = 0; iter < 12; iter++) {
    let moved = false;
    for (let i = 0; i < notes.length; i++) {
      for (let j = i + 1; j < notes.length; j++) {
        const a = notes[i];
        const b = notes[j];
        const dx = (b.cx + b.dx) - (a.cx + a.dx);
        const dy = (b.cy + b.dy) - (a.cy + a.dy);
        const minDx = (a.w + b.w) / 2 + gap;
        const minDy = (a.h + b.h) / 2 + gap;
        if (Math.abs(dx) < minDx && Math.abs(dy) < minDy) {
          const pushY = Math.ceil((minDy - Math.abs(dy)) / 2);
          const sign = dy >= 0 ? 1 : -1;
          a.dy -= sign * pushY;
          b.dy += sign * pushY;
          moved = true;
          anyMoved = true;
        }
      }
    }
    for (const a of notes) {
      for (const obs of obstacles) {
        const dx = (a.cx + a.dx) - obs.cx;
        const dy = (a.cy + a.dy) - obs.cy;
        const minDx = (a.w + obs.w) / 2 + gap;
        const minDy = (a.h + obs.h) / 2 + gap;
        if (Math.abs(dx) < minDx && Math.abs(dy) < minDy) {
          const pushX = minDx - Math.abs(dx);
          const pushY = minDy - Math.abs(dy);
          if (pushY <= pushX) {
            a.dy += (dy >= 0 ? 1 : -1) * Math.ceil(pushY);
          } else {
            a.dx += (dx >= 0 ? 1 : -1) * Math.ceil(pushX);
          }
          moved = true;
          anyMoved = true;
        }
      }
    }
    if (!moved) break;
  }

  if (!anyMoved) return;
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const n of notes) {
    if (Math.abs(n.dx) > 0.5 || Math.abs(n.dy) > 0.5) {
      n.el.setAttribute('transform', `translate(${Math.round((n.origTr.x + n.dx) * 10) / 10}, ${Math.round((n.origTr.y + n.dy) * 10) / 10})`);
      minX = Math.min(minX, n.x + n.dx);
      minY = Math.min(minY, n.y + n.dy);
      maxX = Math.max(maxX, n.x + n.dx + n.w);
      maxY = Math.max(maxY, n.y + n.dy + n.h);
    }
  }
  if (Number.isFinite(minX)) {
    expandViewBoxToInclude(svg, minX, minY, maxX, maxY, 16);
  }
}

// SVG path の絶対座標（M/L/C/S/Q/T/H/V）を (dx, dy) 平行移動する
function shiftPathD(d, dx, dy) {
  if (!d || (dx === 0 && dy === 0)) return d;
  const tokens = d.match(/[a-zA-Z]|[-+]?(?:\d*\.\d+|\d+)(?:[eE][-+]?\d+)?/g);
  if (!tokens) return d;
  const out = [];
  let cmd = '';
  let i = 0;
  const fmt = v => String(Math.round(v * 100) / 100);
  while (i < tokens.length) {
    const tk = tokens[i];
    if (/^[a-zA-Z]$/.test(tk)) {
      cmd = tk;
      out.push(tk);
      i++;
      continue;
    }
    const num = parseFloat(tk);
    if (cmd === 'M' || cmd === 'L' || cmd === 'T') {
      out.push(fmt(num + dx), fmt(parseFloat(tokens[i + 1]) + dy));
      i += 2;
    } else if (cmd === 'H') {
      out.push(fmt(num + dx));
      i += 1;
    } else if (cmd === 'V') {
      out.push(fmt(num + dy));
      i += 1;
    } else if (cmd === 'C') {
      for (let k = 0; k < 6; k += 2) {
        out.push(fmt(parseFloat(tokens[i + k]) + dx), fmt(parseFloat(tokens[i + k + 1]) + dy));
      }
      i += 6;
    } else if (cmd === 'S' || cmd === 'Q') {
      for (let k = 0; k < 4; k += 2) {
        out.push(fmt(parseFloat(tokens[i + k]) + dx), fmt(parseFloat(tokens[i + k + 1]) + dy));
      }
      i += 4;
    } else if (cmd === 'A') {
      // rx ry x-axis-rotation large-arc-flag sweep-flag x y
      out.push(tokens[i], tokens[i + 1], tokens[i + 2], tokens[i + 3], tokens[i + 4],
        fmt(parseFloat(tokens[i + 5]) + dx), fmt(parseFloat(tokens[i + 6]) + dy));
      i += 7;
    } else {
      // 相対コマンド（m/l/c/s/q/t/h/v/a）はそのまま
      out.push(tk);
      i += 1;
    }
  }
  return out.join(' ');
}

function getPathXRange(d) {
  if (!d) return null;
  const tokens = d.match(/[a-zA-Z]|[-+]?(?:\d*\.\d+|\d+)(?:[eE][-+]?\d+)?/g);
  if (!tokens) return null;
  let cmd = '';
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  let i = 0;
  while (i < tokens.length) {
    const tk = tokens[i];
    if (/^[a-zA-Z]$/.test(tk)) {
      cmd = tk;
      i++;
      continue;
    }
    if (cmd === 'M' || cmd === 'L' || cmd === 'T') {
      const x = parseFloat(tokens[i]), y = parseFloat(tokens[i + 1]);
      if (Number.isFinite(x) && Number.isFinite(y)) {
        minX = Math.min(minX, x); maxX = Math.max(maxX, x);
        minY = Math.min(minY, y); maxY = Math.max(maxY, y);
      }
      i += 2;
    } else if (cmd === 'C') {
      for (let k = 0; k < 6; k += 2) {
        const x = parseFloat(tokens[i + k]), y = parseFloat(tokens[i + k + 1]);
        if (Number.isFinite(x) && Number.isFinite(y)) {
          minX = Math.min(minX, x); maxX = Math.max(maxX, x);
          minY = Math.min(minY, y); maxY = Math.max(maxY, y);
        }
      }
      i += 6;
    } else if (cmd === 'S' || cmd === 'Q') {
      for (let k = 0; k < 4; k += 2) {
        const x = parseFloat(tokens[i + k]), y = parseFloat(tokens[i + k + 1]);
        if (Number.isFinite(x) && Number.isFinite(y)) {
          minX = Math.min(minX, x); maxX = Math.max(maxX, x);
          minY = Math.min(minY, y); maxY = Math.max(maxY, y);
        }
      }
      i += 4;
    } else {
      i += 1;
    }
  }
  return Number.isFinite(minX) ? { minX, maxX, minY, maxY } : null;
}

// #623: 非連結な小グラフや孤立ノードが横一列に伸びる現象（ar > 3.2）を複数段へ均等折り返しする
export function packDisconnectedComponents(svg) {
  if (svg.querySelector('g.cluster')) return;
  const vb = svg.viewBox && svg.viewBox.baseVal;
  if (!vb || vb.width <= 1100 || vb.height <= 0 || vb.width / vb.height <= 3.2) return;

  const nodeEls = Array.from(svg.querySelectorAll('g.node'))
    .filter((n, idx, arr) => !arr.some((o, j) => j !== idx && o.contains(n)));
  if (nodeEls.length < 4) return;

  const edgePathEls = Array.from(
    svg.querySelectorAll('path.flowchart-link, path.relation, path.relationshipLine, path.edge-thickness-normal, g.edgePaths path, g.edgePath path, path[data-edge="true"]')
  );
  const uniqueEdges = Array.from(new Set(edgePathEls)).filter(p => !p.closest('g.node'));
  const labelEls = Array.from(svg.querySelectorAll('g.edgeLabel'));

  const items = [];
  for (const el of nodeEls) {
    const r = estimateElementRect(el);
    if (!r) continue;
    items.push({ kind: 'node', el, minX: r.x, maxX: r.x + r.w, minY: r.y, maxY: r.y + r.h, tr: r.tr });
  }
  for (const el of uniqueEdges) {
    const r = getPathXRange(el.getAttribute('d'));
    if (!r) continue;
    items.push({ kind: 'edge', el, minX: r.minX, maxX: r.maxX, minY: r.minY, maxY: r.maxY });
  }
  for (const el of labelEls) {
    const r = estimateElementRect(el);
    if (!r) continue;
    items.push({ kind: 'label', el, minX: r.x, maxX: r.x + r.w, minY: r.y, maxY: r.y + r.h, tr: r.tr });
  }
  if (items.length === 0) return;

  // Union-Find で「2D 矩形が近接・交差するノード/エッジ/ラベル」を厳密に連結成分化する
  const parent = items.map((_, i) => i);
  const find = x => (parent[x] === x ? x : (parent[x] = find(parent[x])));
  const unite = (a, b) => {
    const ra = find(a), rb = find(b);
    if (ra !== rb) parent[ra] = rb;
  };
  const tol = 18;
  for (let i = 0; i < items.length; i++) {
    const a = items[i];
    for (let j = i + 1; j < items.length; j++) {
      const b = items[j];
      if (a.minX - tol <= b.maxX && a.maxX + tol >= b.minX && a.minY - tol <= b.maxY && a.maxY + tol >= b.minY) {
        unite(i, j);
      }
    }
  }

  const groupMap = new Map();
  for (let i = 0; i < items.length; i++) {
    const root = find(i);
    let g = groupMap.get(root);
    if (!g) {
      g = { items: [], minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity };
      groupMap.set(root, g);
    }
    const it = items[i];
    g.items.push(it);
    g.minX = Math.min(g.minX, it.minX);
    g.maxX = Math.max(g.maxX, it.maxX);
    g.minY = Math.min(g.minY, it.minY);
    g.maxY = Math.max(g.maxY, it.maxY);
  }

  const comps = Array.from(groupMap.values()).sort((a, b) => a.minX - b.minX);
  if (comps.length < 3) return;

  // 目標幅に合わせて複数行へ均等折り返し
  const totalW = comps.reduce((s, c) => s + (c.maxX - c.minX), 0);
  const avgH = comps.reduce((s, c) => s + (c.maxY - c.minY), 0) / comps.length;
  const targetW = Math.max(820, Math.min(1180, Math.sqrt(totalW * Math.max(160, avgH) * 1.75)));
  const gapX = 48;
  const gapY = 52;

  const rows = [];
  let curRow = [];
  let curW = 0;
  for (const c of comps) {
    const cw = c.maxX - c.minX;
    if (curRow.length > 0 && curW + gapX + cw > targetW) {
      rows.push(curRow);
      curRow = [c];
      curW = cw;
    } else {
      curRow.push(c);
      curW += (curRow.length > 1 ? gapX : 0) + cw;
    }
  }
  if (curRow.length > 0) rows.push(curRow);
  if (rows.length <= 1) return;

  const pad = 24;
  let curY = pad;
  let maxRowW = 0;
  for (const row of rows) {
    const rowH = Math.max(...row.map(c => c.maxY - c.minY));
    let curX = pad;
    for (const c of row) {
      const cw = c.maxX - c.minX;
      const ch = c.maxY - c.minY;
      const dx = curX - c.minX;
      const dy = (curY + Math.round((rowH - ch) / 2)) - c.minY;
      for (const it of c.items) {
        if (it.kind === 'edge') {
          it.el.setAttribute('d', shiftPathD(it.el.getAttribute('d'), dx, dy));
        } else {
          const nx = Math.round((it.tr.x + dx) * 10) / 10;
          const ny = Math.round((it.tr.y + dy) * 10) / 10;
          it.el.setAttribute('transform', `translate(${nx}, ${ny})`);
        }
      }
      curX += cw + gapX;
    }
    maxRowW = Math.max(maxRowW, curX - gapX);
    curY += rowH + gapY;
  }

  const newW = Math.ceil(maxRowW + pad);
  const newH = Math.ceil(curY - gapY + pad);
  svg.setAttribute('viewBox', `0 0 ${newW} ${newH}`);
  if (svg.style && svg.style.maxWidth) {
    svg.style.maxWidth = `${newW}px`;
  }
}

// 全図表共通のレイアウト・視認性補正エントリポイント
export function applyDiagramLayoutFixes(svg, diagramType, isVisualMode) {
  const spec = getDiagramSpec(isVisualMode);
  if (diagramType === 'flowchart-v2' || diagramType === 'flowchart') {
    alignDecisionEdgeLabels(svg);
    avoidClusterHeaderOverlap(svg);
    polishClusterHeaders(svg, isVisualMode, spec);
    resolveMermaidEdgeLabelCollisions(svg);
    packDisconnectedComponents(svg);
  } else if (diagramType === 'stateDiagram') {
    resolveMermaidEdgeLabelCollisions(svg);
    resolveStateNoteCollisions(svg);
  } else if (diagramType === 'classDiagram' || diagramType === 'er') {
    resolveMermaidEdgeLabelCollisions(svg);
    packDisconnectedComponents(svg);
  } else if (diagramType === 'pie') {
    enhancePieChart(svg, isVisualMode, spec);
  } else if (diagramType === 'quadrantChart') {
    enhanceQuadrantChart(svg);
  } else if (diagramType === 'gantt' && isVisualMode) {
    enhanceGantt(svg);
  } else if (diagramType === 'journey' && isVisualMode) {
    enhanceJourney(svg);
  }
}
