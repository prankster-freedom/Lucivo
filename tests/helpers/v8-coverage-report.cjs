/**
 * tests/helpers/v8-coverage-report.cjs
 *
 * Node.js の NODE_V8_COVERAGE 出力と esbuild ソースマップから、
 * src/ts/** 単位の分岐カバレッジ（Branch）・関数カバレッジ（Function）・行カバレッジ（Line）を集計する。
 * 外部依存を追加せず、純粋 Node.js で決定論的に計算する。
 */
'use strict';

const fs = require('fs');
const path = require('path');
const { fileURLToPath } = require('url');
const { classifyDomainGroup } = require('../../tools/check-architecture-health.cjs');

const VLQ_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const VLQ_LOOKUP = new Int8Array(128).fill(-1);
for (let i = 0; i < VLQ_CHARS.length; i += 1) {
  VLQ_LOOKUP[VLQ_CHARS.charCodeAt(i)] = i;
}

function decodeVlq(str, indexRef) {
  let result = 0;
  let shift = 0;
  let cont = true;
  while (cont && indexRef.i < str.length) {
    const ch = str.charCodeAt(indexRef.i);
    indexRef.i += 1;
    const digit = ch < 128 ? VLQ_LOOKUP[ch] : -1;
    if (digit < 0) break;
    cont = (digit & 32) !== 0;
    result += (digit & 31) << shift;
    shift += 5;
  }
  const negative = (result & 1) === 1;
  const value = result >> 1;
  return negative ? -value : value;
}

/**
 * esbuild ソースマップ（JSON）を、生成行ごとのセグメント配列に復号する。
 * 各セグメントは [genCol, sourceIdx, origLine, origCol]。
 */
function parseSourceMap(mapObj, mapDir, rootDir) {
  const sources = (mapObj.sources || []).map(src => {
    const abs = path.resolve(mapDir, src);
    return path.relative(rootDir, abs).replace(/\\/g, '/');
  });
  const mappings = String(mapObj.mappings || '');
  const lines = [];
  let genLine = [];
  let genCol = 0;
  let sourceIdx = 0;
  let origLine = 0;
  let origCol = 0;
  const idx = { i: 0 };

  while (idx.i < mappings.length) {
    const ch = mappings[idx.i];
    if (ch === ';') {
      lines.push(genLine);
      genLine = [];
      genCol = 0;
      idx.i += 1;
      continue;
    }
    if (ch === ',') {
      idx.i += 1;
      continue;
    }
    genCol += decodeVlq(mappings, idx);
    if (idx.i < mappings.length && mappings[idx.i] !== ',' && mappings[idx.i] !== ';') {
      sourceIdx += decodeVlq(mappings, idx);
      origLine += decodeVlq(mappings, idx);
      origCol += decodeVlq(mappings, idx);
      if (idx.i < mappings.length && mappings[idx.i] !== ',' && mappings[idx.i] !== ';') {
        decodeVlq(mappings, idx); // nameIdx (unused)
      }
      genLine.push([genCol, sourceIdx, origLine, origCol]);
    }
  }
  lines.push(genLine);
  return { sources, lines };
}

function buildLineStarts(text) {
  const starts = [0];
  for (let i = 0; i < text.length; i += 1) {
    if (text.charCodeAt(i) === 10) starts.push(i + 1);
  }
  return starts;
}

function offsetToLineCol(lineStarts, offset) {
  let lo = 0;
  let hi = lineStarts.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (lineStarts[mid] <= offset) lo = mid + 1;
    else hi = mid - 1;
  }
  const line = Math.max(0, hi);
  return { line, col: Math.max(0, offset - lineStarts[line]) };
}

function lookupOriginal(parsedMap, genLine, genCol) {
  const segs = parsedMap.lines[genLine];
  if (!segs || segs.length === 0) return null;
  let lo = 0;
  let hi = segs.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (segs[mid][0] <= genCol) lo = mid + 1;
    else hi = mid - 1;
  }
  const best = segs[Math.max(0, hi)];
  if (!best) return null;
  const source = parsedMap.sources[best[1]];
  if (!source) return null;
  return { source, line: best[2] + 1, col: best[3] };
}

function listAllProductTsFiles(rootDir) {
  const tsRoot = path.join(rootDir, 'src', 'ts');
  const out = [];
  function walk(dir) {
    if (!fs.existsSync(dir)) return;
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, ent.name);
      if (ent.isDirectory()) walk(full);
      else if (ent.isFile() && ent.name.endsWith('.ts') && !ent.name.endsWith('.d.ts')) {
        const rel = path.relative(rootDir, full).replace(/\\/g, '/');
        const loc = fs.readFileSync(full, 'utf8').split(/\r?\n/).length;
        out.push({ file: rel, loc, domain: classifyDomainGroup(rel) });
      }
    }
  }
  walk(tsRoot);
  return out.sort((a, b) => a.file.localeCompare(b.file));
}

function pct(covered, total) {
  if (total <= 0) return 0;
  return Number(((covered / total) * 100).toFixed(1));
}

/**
 * v8RawDir 内の V8 カバレッジ JSON 群と bundlesDir 内の .cjs/.cjs.map を集計する。
 */
function aggregateV8Coverage({ v8RawDir, bundlesDir, rootDir }) {
  const absBundlesDir = path.resolve(bundlesDir);
  const bundleCache = new Map();
  // file -> { branches: Map<key, boolean>, functions: Map<key, boolean>, lines: Map<number, boolean> }
  const fileStats = new Map();

  function ensureFile(relPath) {
    if (!fileStats.has(relPath)) {
      fileStats.set(relPath, {
        branches: new Map(),
        functions: new Map(),
        lines: new Map()
      });
    }
    return fileStats.get(relPath);
  }

  function loadBundleMeta(bundlePath) {
    if (bundleCache.has(bundlePath)) return bundleCache.get(bundlePath);
    const mapPath = `${bundlePath}.map`;
    const metaPath = `${bundlePath}.meta.json`;
    if (!fs.existsSync(bundlePath) || !fs.existsSync(mapPath)) {
      bundleCache.set(bundlePath, null);
      return null;
    }
    const bundleText = fs.readFileSync(bundlePath, 'utf8');
    const mapObj = JSON.parse(fs.readFileSync(mapPath, 'utf8'));
    const prefixLen = fs.existsSync(metaPath)
      ? (JSON.parse(fs.readFileSync(metaPath, 'utf8')).prefixLen || 0)
      : 0;
    const codeText = bundleText.slice(prefixLen);
    const meta = {
      prefixLen,
      lineStarts: buildLineStarts(codeText),
      parsedMap: parseSourceMap(mapObj, path.dirname(mapPath), rootDir)
    };
    bundleCache.set(bundlePath, meta);
    return meta;
  }

  const rawFiles = fs.existsSync(v8RawDir)
    ? fs.readdirSync(v8RawDir).filter(f => f.endsWith('.json')).sort()
    : [];

  for (const rawFile of rawFiles) {
    let parsed;
    try {
      parsed = JSON.parse(fs.readFileSync(path.join(v8RawDir, rawFile), 'utf8'));
    } catch {
      continue;
    }
    for (const script of parsed.result || []) {
      const url = String(script.url || '');
      let filePath = '';
      if (url.startsWith('file://')) {
        try {
          filePath = fileURLToPath(url);
        } catch {
          continue;
        }
      } else if (path.isAbsolute(url)) {
        filePath = url;
      } else {
        continue;
      }
      if (!path.resolve(filePath).startsWith(absBundlesDir)) continue;
      const meta = loadBundleMeta(filePath);
      if (!meta) continue;

      for (const fn of script.functions || []) {
        const ranges = fn.ranges || [];
        if (ranges.length === 0) continue;

        // 関数本体（ranges[0]）
        const rootRange = ranges[0];
        const fnStartOff = Math.max(0, rootRange.startOffset - meta.prefixLen);
        const fnPos = offsetToLineCol(meta.lineStarts, fnStartOff);
        const fnOrig = lookupOriginal(meta.parsedMap, fnPos.line, fnPos.col);
        if (fnOrig && fnOrig.source.startsWith('src/ts/') && !fnOrig.source.endsWith('.d.ts')) {
          const st = ensureFile(fnOrig.source);
          const fnKey = `${fnOrig.line}:${fnOrig.col}`;
          const prev = st.functions.get(fnKey) || false;
          st.functions.set(fnKey, prev || rootRange.count > 0);
        }

        // ブロック（分岐）レンジ: isBlockCoverage が真なら全レンジを走査
        for (let rIdx = 0; rIdx < ranges.length; rIdx += 1) {
          const rg = ranges[rIdx];
          const startOff = Math.max(0, rg.startOffset - meta.prefixLen);
          const endOff = Math.max(startOff, rg.endOffset - meta.prefixLen);
          const startLC = offsetToLineCol(meta.lineStarts, startOff);
          const endLC = offsetToLineCol(meta.lineStarts, endOff);
          const origStart = lookupOriginal(meta.parsedMap, startLC.line, startLC.col);
          if (!origStart || !origStart.source.startsWith('src/ts/') || origStart.source.endsWith('.d.ts')) continue;
          const origEnd = lookupOriginal(meta.parsedMap, endLC.line, endLC.col) || origStart;

          const st = ensureFile(origStart.source);
          const hit = rg.count > 0;

          // 非ルートブロックは分岐（if/else/ternary/&&/||/switch/catch/loop）として集計
          if (fn.isBlockCoverage && rIdx > 0) {
            const bKey = `${origStart.line}:${origStart.col}-${origEnd.line}:${origEnd.col}`;
            const prevB = st.branches.get(bKey) || false;
            st.branches.set(bKey, prevB || hit);
          }

          // 行カバレッジ（生成コードの各行をオリジナル行へマップ）
          const maxLine = Math.min(endLC.line, meta.lineStarts.length - 1);
          for (let gl = startLC.line; gl <= maxLine; gl += 1) {
            const col = gl === startLC.line ? startLC.col : 0;
            const mapped = lookupOriginal(meta.parsedMap, gl, col);
            if (!mapped || mapped.source !== origStart.source) continue;
            const prevL = st.lines.get(mapped.line) || false;
            st.lines.set(mapped.line, prevL || hit);
          }
        }
      }
    }
  }

  const allProductFiles = listAllProductTsFiles(rootDir);
  const perFile = [];
  const byDomainMap = new Map();

  let totalBranches = 0;
  let coveredBranches = 0;
  let totalFunctions = 0;
  let coveredFunctions = 0;
  let totalLines = 0;
  let coveredLines = 0;
  let instrumentedFiles = 0;

  for (const pf of allProductFiles) {
    const st = fileStats.get(pf.file);
    const branchesTotal = st ? st.branches.size : 0;
    const branchesCovered = st ? Array.from(st.branches.values()).filter(Boolean).length : 0;
    const functionsTotal = st ? st.functions.size : 0;
    const functionsCovered = st ? Array.from(st.functions.values()).filter(Boolean).length : 0;
    const linesTotal = st ? st.lines.size : 0;
    const linesCovered = st ? Array.from(st.lines.values()).filter(Boolean).length : 0;
    const loaded = Boolean(st && (functionsTotal > 0 || linesTotal > 0));

    if (loaded) {
      instrumentedFiles += 1;
      totalBranches += branchesTotal;
      coveredBranches += branchesCovered;
      totalFunctions += functionsTotal;
      coveredFunctions += functionsCovered;
      totalLines += linesTotal;
      coveredLines += linesCovered;
    }

    const entry = {
      file: pf.file,
      domain: pf.domain,
      loc: pf.loc,
      loaded,
      branchesCovered,
      branchesTotal,
      branchPct: pct(branchesCovered, branchesTotal),
      functionsCovered,
      functionsTotal,
      functionPct: pct(functionsCovered, functionsTotal),
      linesCovered,
      linesTotal,
      linePct: pct(linesCovered, linesTotal)
    };
    perFile.push(entry);

    if (!byDomainMap.has(pf.domain)) {
      byDomainMap.set(pf.domain, {
        domain: pf.domain,
        totalFiles: 0,
        loadedFiles: 0,
        branchesCovered: 0,
        branchesTotal: 0,
        functionsCovered: 0,
        functionsTotal: 0,
        linesCovered: 0,
        linesTotal: 0
      });
    }
    const d = byDomainMap.get(pf.domain);
    d.totalFiles += 1;
    if (loaded) {
      d.loadedFiles += 1;
      d.branchesCovered += branchesCovered;
      d.branchesTotal += branchesTotal;
      d.functionsCovered += functionsCovered;
      d.functionsTotal += functionsTotal;
      d.linesCovered += linesCovered;
      d.linesTotal += linesTotal;
    }
  }

  const byDomain = Array.from(byDomainMap.values())
    .map(d => ({
      ...d,
      branchPct: pct(d.branchesCovered, d.branchesTotal),
      functionPct: pct(d.functionsCovered, d.functionsTotal),
      linePct: pct(d.linesCovered, d.linesTotal)
    }))
    .sort((a, b) => a.domain.localeCompare(b.domain));

  const lowBranchLoaded = perFile
    .filter(f => f.loaded && f.branchesTotal >= 5)
    .sort((a, b) => a.branchPct - b.branchPct || b.branchesTotal - a.branchesTotal)
    .slice(0, 12);

  return {
    totals: {
      productFiles: allProductFiles.length,
      instrumentedFiles,
      branchesCovered: coveredBranches,
      branchesTotal: totalBranches,
      branchPct: pct(coveredBranches, totalBranches),
      functionsCovered: coveredFunctions,
      functionsTotal: totalFunctions,
      functionPct: pct(coveredFunctions, totalFunctions),
      linesCovered: coveredLines,
      linesTotal: totalLines,
      linePct: pct(coveredLines, totalLines)
    },
    byDomain,
    lowBranchLoaded,
    perFile
  };
}

module.exports = {
  decodeVlq,
  parseSourceMap,
  aggregateV8Coverage
};
