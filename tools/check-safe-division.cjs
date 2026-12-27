/**
 * tools/check-safe-division.cjs
 *
 * esbuild + espree（ESTree AST）を用いて src/ts/ 内の以下を静的に検知する L0 チェッカー（#696）:
 *  1. unsafe-division: 分母が静的に非ゼロ定数と確定しない生の除算・剰余（/, /=, %, %=）
 *  2. unsafe-number-or-fallback: Number(x || fallback) / parseFloat(x || fallback) / parseInt(x || fallback)
 *     のように文字列 '0' が truthy として素通りする falsy フォールバック変換
 *
 * 許可される記述:
 *  - 分母が非ゼロ数値リテラル（例: / 2, / 25.4）または同ファイル内で静的に非ゼロと確定する const 定数・Math.PI 等
 *  - 共通ヘルパー（safeDiv / safePositiveDiv / safeMod / toPositiveNumber / toFiniteNumber）の使用
 *  - 該当行または直前行に理由付き抑制コメントがある場合:
 *      // safe-div: <非ゼロである根拠>
 *      // safe-number: <falsy 変換が意図的である根拠>
 *
 * 使い方:
 *   node tools/check-safe-division.cjs                   # ベースライン（tools/safe-division-baseline.json）を超過した違反をエラー
 *   node tools/check-safe-division.cjs --strict          # ベースラインを無視して全違反をエラー
 *   node tools/check-safe-division.cjs --json            # 検出結果を JSON 出力
 *   node tools/check-safe-division.cjs --update-baseline # 現在の違反件数でベースラインファイルを更新
 */
'use strict';

const fs = require('fs');
const path = require('path');
const esbuild = require('esbuild');
const espree = require('espree');

const ROOT = path.resolve(__dirname, '..');
const DEFAULT_BASELINE_PATH = path.join(__dirname, 'safe-division-baseline.json');

const KNOWN_NON_ZERO_MATH_PROPS = new Set([
  'PI', 'E', 'LN2', 'LN10', 'LOG2E', 'LOG10E', 'SQRT1_2', 'SQRT2'
]);

const DIV_BINARY_OPS = new Set(['/', '%']);
const DIV_ASSIGN_OPS = new Set(['/=', '%=']);
const NUMBER_CONVERTERS = new Set(['Number', 'parseFloat', 'parseInt']);

const SAFE_DIV_COMMENT_RE = /\/\/\s*safe-div:\s*\S/;
const SAFE_NUMBER_COMMENT_RE = /\/\/\s*safe-number:\s*\S/;

const VLQ_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const VLQ_LOOKUP = new Int8Array(128).fill(-1);
for (let i = 0; i < VLQ_CHARS.length; i++) VLQ_LOOKUP[VLQ_CHARS.charCodeAt(i)] = i;

/**
 * SourceMap v3 の mappings をデコードし、生成後 (line 1-based, col 0-based) -> 元 (line 1-based, col 1-based) を逆引きする。
 */
function createSourceMapResolver(rawMapJson) {
  const map = JSON.parse(rawMapJson);
  const lines = map.mappings.split(';');
  const decodedLines = [];
  let srcIdx = 0;
  let origLine = 0;
  let origCol = 0;

  for (const lineStr of lines) {
    const segs = [];
    let genCol = 0;
    if (lineStr) {
      for (const seg of lineStr.split(',')) {
        const fields = [];
        let shift = 0;
        let value = 0;
        for (let i = 0; i < seg.length; i++) {
          const digit = VLQ_LOOKUP[seg.charCodeAt(i)];
          if (digit < 0) continue;
          const cont = digit & 32;
          value += (digit & 31) << shift;
          if (cont) {
            shift += 5;
          } else {
            const neg = (value & 1) === 1;
            const num = value >> 1;
            fields.push(neg ? -num : num);
            value = 0;
            shift = 0;
          }
        }
        if (fields.length >= 1) genCol += fields[0];
        if (fields.length >= 4) {
          srcIdx += fields[1];
          origLine += fields[2];
          origCol += fields[3];
          segs.push({ genCol, origLine: origLine + 1, origCol: origCol + 1, srcIdx });
        }
      }
    }
    decodedLines.push(segs);
  }

  return function resolve(genLine1Based, genCol0Based) {
    const segs = decodedLines[genLine1Based - 1];
    if (!segs || segs.length === 0) return { line: genLine1Based, col: genCol0Based + 1 };
    let best = segs[0];
    for (const s of segs) {
      if (s.genCol <= genCol0Based) best = s;
      else break;
    }
    return { line: best.origLine, col: best.origCol };
  };
}

function walkTsFiles(dir, rootDir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) {
      walkTsFiles(full, rootDir, out);
    } else if (ent.isFile() && ent.name.endsWith('.ts') && !ent.name.endsWith('.d.ts')) {
      out.push(path.relative(rootDir, full).replace(/\\/g, '/'));
    }
  }
  return out.sort();
}

function walkEstree(node, visitor) {
  if (!node || typeof node !== 'object') return;
  if (typeof node.type === 'string') {
    visitor(node);
  }
  for (const key of Object.keys(node)) {
    if (key === 'loc' || key === 'range' || key === 'start' || key === 'end') continue;
    const child = node[key];
    if (Array.isArray(child)) {
      for (const item of child) {
        if (item && typeof item === 'object' && typeof item.type === 'string') {
          walkEstree(item, visitor);
        }
      }
    } else if (child && typeof child === 'object' && typeof child.type === 'string') {
      walkEstree(child, visitor);
    }
  }
}

/**
 * ESTree 式の値が静的に有限数値として評価できる場合のみ数値を返す（確定できなければ null）。
 */
function evalStaticNumber(node, constValues, depth = 0) {
  if (!node || depth > 8) return null;
  if (node.type === 'Literal' && typeof node.value === 'number') {
    return Number.isFinite(node.value) ? node.value : null;
  }
  if (node.type === 'UnaryExpression') {
    const inner = evalStaticNumber(node.argument, constValues, depth + 1);
    if (inner === null) return null;
    if (node.operator === '-') return -inner;
    if (node.operator === '+') return +inner;
    return null;
  }
  if (node.type === 'Identifier') {
    return constValues.has(node.name) ? constValues.get(node.name) : null;
  }
  if (
    node.type === 'MemberExpression'
    && !node.computed
    && node.object.type === 'Identifier'
    && node.object.name === 'Math'
    && node.property.type === 'Identifier'
    && KNOWN_NON_ZERO_MATH_PROPS.has(node.property.name)
  ) {
    return Math[node.property.name];
  }
  if (node.type === 'BinaryExpression') {
    const left = evalStaticNumber(node.left, constValues, depth + 1);
    const right = evalStaticNumber(node.right, constValues, depth + 1);
    if (left === null || right === null) return null;
    let res = null;
    switch (node.operator) {
      case '+': res = left + right; break;
      case '-': res = left - right; break;
      case '*': res = left * right; break;
      case '/': res = right !== 0 ? left / right : null; break;
      case '**': res = left ** right; break;
      default: return null;
    }
    return res !== null && Number.isFinite(res) ? res : null;
  }
  return null;
}

/**
 * ファイル内の const 変数で静的に数値が確定するものを収集する。
 * 同名変数が複数箇所で別値に宣言されている場合は安全側（不明）に倒す。
 */
function collectStaticConstNumbers(ast) {
  const values = new Map();
  const ambiguous = new Set();

  function record(name, val) {
    if (ambiguous.has(name)) return;
    if (values.has(name) && values.get(name) !== val) {
      values.delete(name);
      ambiguous.add(name);
      return;
    }
    values.set(name, val);
  }

  for (let pass = 0; pass < 2; pass++) {
    walkEstree(ast, node => {
      if (node.type === 'VariableDeclaration' && node.kind === 'const') {
        for (const decl of node.declarations) {
          if (decl.id && decl.id.type === 'Identifier' && decl.init) {
            const val = evalStaticNumber(decl.init, values);
            if (val !== null) {
              record(decl.id.name, val);
            } else if (pass === 0 && values.has(decl.id.name)) {
              values.delete(decl.id.name);
              ambiguous.add(decl.id.name);
            }
          }
        }
      }
    });
  }
  return values;
}

function hasSuppressionComment(lines, lineNumber, pattern) {
  const idx = lineNumber - 1;
  if (idx >= 0 && idx < lines.length && pattern.test(lines[idx])) return true;
  if (idx - 1 >= 0 && pattern.test(lines[idx - 1])) return true;
  return false;
}

function isNonZeroFallbackExpr(node, constValues) {
  const num = evalStaticNumber(node, constValues);
  if (num !== null) return num !== 0;
  if (node.type === 'Literal' && typeof node.value === 'string') {
    const trimmed = node.value.trim();
    if (!trimmed) return false;
    const parsed = Number(trimmed);
    return Number.isFinite(parsed) && parsed !== 0;
  }
  if (node.type === 'TemplateLiteral' && node.expressions.length === 0 && node.quasis.length === 1) {
    const trimmed = (node.quasis[0].value.cooked || '').trim();
    if (!trimmed) return false;
    const parsed = Number(trimmed);
    return Number.isFinite(parsed) && parsed !== 0;
  }
  return false;
}

/**
 * 単一の TypeScript ソース文字列を検査し、違反リストを返す。
 */
function analyzeSource(filePath, sourceText) {
  const transformed = esbuild.transformSync(sourceText, {
    loader: 'ts',
    format: 'esm',
    target: 'es2022',
    sourcemap: true,
    sourcefile: filePath
  });
  const resolvePos = createSourceMapResolver(transformed.map);
  const ast = espree.parse(transformed.code, {
    ecmaVersion: 'latest',
    sourceType: 'module',
    loc: true
  });

  const lines = sourceText.split(/\r?\n/);
  const constValues = collectStaticConstNumbers(ast);
  const findings = [];

  walkEstree(ast, node => {
    // 1. 動的除算・剰余の検査（/, %, /=, %=）
    const isDivBinary = node.type === 'BinaryExpression' && DIV_BINARY_OPS.has(node.operator);
    const isDivAssign = node.type === 'AssignmentExpression' && DIV_ASSIGN_OPS.has(node.operator);
    if (isDivBinary || isDivAssign) {
      const staticDen = evalStaticNumber(node.right, constValues);
      const isSafeStatic = staticDen !== null && staticDen !== 0;
      if (!isSafeStatic) {
        const locStart = node.right.loc ? node.right.loc.start : node.loc.start;
        const orig = resolvePos(locStart.line, locStart.column);
        if (!hasSuppressionComment(lines, orig.line, SAFE_DIV_COMMENT_RE)) {
          const snippet = lines[orig.line - 1] ? lines[orig.line - 1].trim() : '';
          findings.push({
            file: filePath,
            line: orig.line,
            col: orig.col,
            rule: 'unsafe-division',
            operator: node.operator,
            message: staticDen === 0
              ? `定数 0 による演算 (${node.operator} 0) が検出されました`
              : `分母が静的に非ゼロと確定しない生の演算 (${node.operator}) です。safeDiv / safePositiveDiv / safeMod を使用するか、根拠付き // safe-div: コメントを記載してください`,
            snippet
          });
        }
      }
    }

    // 2. Number(x || nonZeroFallback) の falsy 素通り検査
    if (
      node.type === 'CallExpression'
      && node.callee.type === 'Identifier'
      && NUMBER_CONVERTERS.has(node.callee.name)
      && node.arguments.length >= 1
    ) {
      const arg0 = node.arguments[0];
      if (
        arg0.type === 'LogicalExpression'
        && arg0.operator === '||'
        && isNonZeroFallbackExpr(arg0.right, constValues)
      ) {
        const orig = resolvePos(node.loc.start.line, node.loc.start.column);
        if (!hasSuppressionComment(lines, orig.line, SAFE_NUMBER_COMMENT_RE)) {
          const snippet = lines[orig.line - 1] ? lines[orig.line - 1].trim() : '';
          findings.push({
            file: filePath,
            line: orig.line,
            col: orig.col,
            rule: 'unsafe-number-or-fallback',
            operator: '||',
            message: `${node.callee.name}(... || fallback) は文字列 '0' や 0 の扱いに罠があります。toPositiveNumber / toFiniteNumber を使用してください`,
            snippet
          });
        }
      }
    }
  });

  return findings;
}

function summarizeByFile(findings) {
  const counts = {};
  for (const f of findings) {
    counts[f.file] = (counts[f.file] || 0) + 1;
  }
  const sorted = {};
  for (const key of Object.keys(counts).sort()) {
    sorted[key] = counts[key];
  }
  return sorted;
}

function loadBaseline(baselinePath) {
  if (!baselinePath || !fs.existsSync(baselinePath)) return null;
  const parsed = JSON.parse(fs.readFileSync(baselinePath, 'utf8'));
  return parsed && typeof parsed.files === 'object' ? parsed.files : {};
}

function checkSafeDivision(options = {}) {
  const rootDir = options.rootDir || ROOT;
  const srcDir = options.srcDir || path.join(rootDir, 'src', 'ts');
  const strict = Boolean(options.strict);
  const baselinePath = options.baselinePath !== undefined
    ? options.baselinePath
    : path.join(rootDir, 'tools', 'safe-division-baseline.json');

  const files = walkTsFiles(srcDir, rootDir);
  const allFindings = [];
  for (const rel of files) {
    const abs = path.join(rootDir, rel);
    const src = fs.readFileSync(abs, 'utf8');
    allFindings.push(...analyzeSource(rel, src));
  }

  const countsByFile = summarizeByFile(allFindings);
  const baseline = strict ? null : loadBaseline(baselinePath);
  const errors = [];
  const reducible = [];

  if (!baseline) {
    for (const f of allFindings) {
      errors.push(`${f.file}:${f.line}:${f.col} [${f.rule}] ${f.message}`);
    }
  } else {
    for (const [file, count] of Object.entries(countsByFile)) {
      const allowed = baseline[file] || 0;
      if (count > allowed) {
        const fileFindings = allFindings.filter(f => f.file === file);
        errors.push(`${file}: 違反件数がベースラインを超過 (${count} > 許可上限 ${allowed})`);
        for (const f of fileFindings) {
          errors.push(`  ${f.file}:${f.line}:${f.col} [${f.rule}] ${f.snippet}`);
        }
      } else if (count < allowed) {
        reducible.push(`${file}: ${allowed} -> ${count}`);
      }
    }
    for (const [file, allowed] of Object.entries(baseline)) {
      if (allowed > 0 && !countsByFile[file]) {
        reducible.push(`${file}: ${allowed} -> 0`);
      }
    }
  }

  return {
    filesChecked: files.length,
    totalFindings: allFindings.length,
    byRule: {
      'unsafe-division': allFindings.filter(f => f.rule === 'unsafe-division').length,
      'unsafe-number-or-fallback': allFindings.filter(f => f.rule === 'unsafe-number-or-fallback').length
    },
    countsByFile,
    findings: allFindings,
    baselineUsed: Boolean(baseline),
    reducible,
    errors
  };
}

function writeBaseline(result, baselinePath = DEFAULT_BASELINE_PATH) {
  const payload = {
    _comment: 'PR 1 一時ベースライン（#696）。PR 2 で既存動的除算を safeDiv 等へ移行し、このファイル自体を撤廃する。新規ファイル・件数増加は L0 で即エラー。',
    total: result.totalFindings,
    files: result.countsByFile
  };
  fs.writeFileSync(baselinePath, `${JSON.stringify(payload, null, 2)}\n`, 'utf8');
}

function main(argv = process.argv.slice(2)) {
  const strict = argv.includes('--strict');
  const json = argv.includes('--json');
  const updateBaseline = argv.includes('--update-baseline');

  if (updateBaseline) {
    const res = checkSafeDivision({ strict: true });
    writeBaseline(res, DEFAULT_BASELINE_PATH);
    console.log(`ベースラインを更新しました: ${res.totalFindings} 件（${Object.keys(res.countsByFile).length} ファイル）-> tools/safe-division-baseline.json`);
    return 0;
  }

  const res = checkSafeDivision({ strict });
  if (json) {
    console.log(JSON.stringify(res, null, 2));
    return res.errors.length > 0 ? 1 : 0;
  }

  if (res.errors.length > 0) {
    console.error(`安全除算・数値変換チェックでエラーを検出しました（${res.errors.length} 行）:`);
    for (const err of res.errors) console.error(err);
    return 1;
  }

  const modeLabel = res.baselineUsed
    ? `ベースライン内（既存 ${res.totalFindings} 件 / 超過 0 件）`
    : '完全準拠（違反 0 件）';
  console.log(`安全除算・数値変換チェック OK: ${res.filesChecked} ファイル検査 / ${modeLabel}`);
  if (res.reducible.length > 0) {
    console.log(`  ベースライン削減可能（${res.reducible.length} ファイル）: --update-baseline で縮小できます`);
  }
  return 0;
}

if (require.main === module) {
  process.exit(main());
}

module.exports = {
  analyzeSource,
  checkSafeDivision,
  evalStaticNumber,
  summarizeByFile,
  writeBaseline
};
