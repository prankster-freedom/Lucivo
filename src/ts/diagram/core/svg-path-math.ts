// Mermaid SVG レイアウト補正の純粋幾何・座標・色輝度計算ロジック（DOM 非依存）。
// svg-layout-fixes.ts から分離し、L1 単体テストで異常 SVG・座標境界を決定論的に検証する。

export interface PolylinePoint {
  cmd: string;
  x: number;
  y: number;
}

const NUM_RE = '[-+]?(?:\\d*\\.\\d+|\\d+)(?:[eE][-+]?\\d+)?';
const TRANSLATE_RE = new RegExp(`translate\\(\\s*(${NUM_RE})(?:[\\s,]+(${NUM_RE}))?\\s*\\)`);

// transform="translate(x, y)" から座標を読み取る（指数表記・符号対応、NaN ガード付き）
export function parseTranslate(transformStr: string | null | undefined): { x: number; y: number } | null {
  const m = TRANSLATE_RE.exec(transformStr || '');
  if (!m) return null;
  const x = parseFloat(m[1]);
  const y = m[2] !== undefined ? parseFloat(m[2]) : 0;
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
  return { x, y };
}

// ポリライン形式の path d ("M x,y L x,y ...") を点配列に変換（曲線コマンドがある場合は null）
export function parsePolylinePoints(d: string | null | undefined): PolylinePoint[] | null {
  if (!d || /[CQSTA]/i.test(d)) return null;
  const pts: PolylinePoint[] = [];
  const re = /([ML])\s*([-\d.]+)[\s,]+([-\d.]+)/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(d)) !== null) {
    const x = parseFloat(m[2]);
    const y = parseFloat(m[3]);
    if (Number.isFinite(x) && Number.isFinite(y)) {
      pts.push({ cmd: m[1].toUpperCase(), x, y });
    }
  }
  return pts.length >= 2 ? pts : null;
}

export function serializePolylinePoints(pts: ReadonlyArray<{ x: number; y: number }>): string {
  return pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x},${p.y}`).join('');
}

// 色（#RRGGBB または rgb(r, g, b)）の相対輝度（0〜1）。読めない形式は null
export function relativeLuminance(color: string | null | undefined): number | null {
  if (!color) return null;
  let rgb: number[] | null = null;
  const trimmed = color.trim();
  const hex = /^#([0-9a-f]{6})$/i.exec(trimmed);
  if (hex) {
    const v = parseInt(hex[1], 16);
    rgb = [(v >> 16) & 255, (v >> 8) & 255, v & 255];
  } else {
    const m = trimmed.match(/[\d.]+/g);
    if (/^rgb/i.test(trimmed) && m && m.length >= 3) rgb = m.slice(0, 3).map(Number);
  }
  if (!rgb) return null;
  const lin = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(rgb[0]) + 0.7152 * lin(rgb[1]) + 0.0722 * lin(rgb[2]);
}

// SVG path の絶対座標（M/L/C/S/Q/T/H/V/A）を (dx, dy) 平行移動する（切り詰め異常 SVG で NaN を出さない）
export function shiftPathD(d: string, dx: number, dy: number): string {
  if (!d || (dx === 0 && dy === 0)) return d;
  const tokens = d.match(/[a-zA-Z]|[-+]?(?:\d*\.\d+|\d+)(?:[eE][-+]?\d+)?/g);
  if (!tokens) return d;
  const out: string[] = [];
  let cmd = '';
  let i = 0;
  const fmt = (v: number) => String(Math.round(v * 100) / 100);
  while (i < tokens.length) {
    const tk = tokens[i];
    if (/^[a-zA-Z]$/.test(tk)) {
      cmd = tk;
      out.push(tk);
      i += 1;
      continue;
    }
    const num = parseFloat(tk);
    if ((cmd === 'M' || cmd === 'L' || cmd === 'T') && i + 1 < tokens.length) {
      out.push(fmt(num + dx), fmt(parseFloat(tokens[i + 1]) + dy));
      i += 2;
    } else if (cmd === 'H') {
      out.push(fmt(num + dx));
      i += 1;
    } else if (cmd === 'V') {
      out.push(fmt(num + dy));
      i += 1;
    } else if (cmd === 'C' && i + 5 < tokens.length) {
      for (let k = 0; k < 6; k += 2) {
        out.push(fmt(parseFloat(tokens[i + k]) + dx), fmt(parseFloat(tokens[i + k + 1]) + dy));
      }
      i += 6;
    } else if ((cmd === 'S' || cmd === 'Q') && i + 3 < tokens.length) {
      for (let k = 0; k < 4; k += 2) {
        out.push(fmt(parseFloat(tokens[i + k]) + dx), fmt(parseFloat(tokens[i + k + 1]) + dy));
      }
      i += 4;
    } else if (cmd === 'A' && i + 6 < tokens.length) {
      out.push(
        tokens[i], tokens[i + 1], tokens[i + 2], tokens[i + 3], tokens[i + 4],
        fmt(parseFloat(tokens[i + 5]) + dx), fmt(parseFloat(tokens[i + 6]) + dy)
      );
      i += 7;
    } else {
      out.push(tk);
      i += 1;
    }
  }
  return out.join(' ');
}

export function getPathXRange(d: string | null | undefined): { minX: number; maxX: number; minY: number; maxY: number } | null {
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
      i += 1;
      continue;
    }
    if ((cmd === 'M' || cmd === 'L' || cmd === 'T') && i + 1 < tokens.length) {
      const x = parseFloat(tokens[i]), y = parseFloat(tokens[i + 1]);
      if (Number.isFinite(x) && Number.isFinite(y)) {
        minX = Math.min(minX, x); maxX = Math.max(maxX, x);
        minY = Math.min(minY, y); maxY = Math.max(maxY, y);
      }
      i += 2;
    } else if (cmd === 'C' && i + 5 < tokens.length) {
      for (let k = 0; k < 6; k += 2) {
        const x = parseFloat(tokens[i + k]), y = parseFloat(tokens[i + k + 1]);
        if (Number.isFinite(x) && Number.isFinite(y)) {
          minX = Math.min(minX, x); maxX = Math.max(maxX, x);
          minY = Math.min(minY, y); maxY = Math.max(maxY, y);
        }
      }
      i += 6;
    } else if ((cmd === 'S' || cmd === 'Q') && i + 3 < tokens.length) {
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
