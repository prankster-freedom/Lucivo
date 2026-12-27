// 静的バグ検出ルール（壊れた文字列・制御文字・不正比較・到達不能等）を JS/TS/CJS 全体へ適用する（#696）
const esbuild = require('esbuild');
const espree = require('espree');

// 追加依存なしで TypeScript ソースを ESLint 10 へ渡す軽量カスタムパーサ
const tsEsbuildParser = {
  meta: { name: 'lucivo-ts-esbuild-parser', version: '1.0.0' },
  parseForESLint(code, options) {
    const transformed = esbuild.transformSync(code, {
      loader: 'ts',
      format: 'esm',
      target: 'es2022',
      sourcefile: options && options.filePath ? options.filePath : 'input.ts'
    });
    const ast = espree.parse(transformed.code, {
      ecmaVersion: 'latest',
      sourceType: 'module',
      loc: true,
      range: true,
      comment: true,
      tokens: true
    });
    return { ast };
  }
};

const BUG_GUARD_RULES = {
  // 正規表現に紛れ込んだ制御文字（\b が 0x08 に変わるなど）
  'no-control-regex': 'error',
  // 文字列や正規表現の中の不正な空白文字
  'no-irregular-whitespace': ['error', { skipStrings: false, skipRegExps: false, skipTemplates: false }],
  // 常に真偽が固定される誤った式（例: a === b || true, !x == y）
  'no-constant-binary-expression': 'error',
  // 自己比較（x === x 等。NaN 判定には Number.isNaN を使う）
  'no-self-compare': 'error',
  // NaN との直接比較（x === NaN は常に false）
  'use-isnan': 'error',
  // typeof の誤記（typeof x === 'strnig' 等）
  'valid-typeof': 'error',
  // オブジェクトリテラルのキー重複・switch case 重複・否定演算子の誤用
  'no-dupe-keys': 'error',
  'no-duplicate-case': 'error',
  'no-unsafe-negation': 'error'
};

module.exports = [
  {
    // VS Code 拡張版のビルド出力と、実機テストが取得する VS Code（vscode-extension/.vscode-test/）も検査しない
    ignores: ['public/vendor/**', 'dist/**', 'node_modules/**', 'work/**', 'dist-vscode/**', 'vscode-extension/media/**', 'vscode-extension/out/**', 'vscode-extension/.vscode-test/**']
  },
  {
    files: ['src/ts/**/*.ts'],
    ignores: ['src/ts/**/*.d.ts'],
    languageOptions: {
      ecmaVersion: 'latest',
      sourceType: 'module',
      parser: tsEsbuildParser
    },
    rules: BUG_GUARD_RULES
  },
  {
    files: ['public/js/**/*.js'],
    languageOptions: { ecmaVersion: 'latest', sourceType: 'script' },
    rules: BUG_GUARD_RULES
  },
  {
    files: ['tests/**/*.cjs', 'tools/**/*.cjs', 'agents-support-tools/**/*.cjs', 'vscode-extension/src/**/*.cjs', 'eslint.config.cjs'],
    languageOptions: { ecmaVersion: 'latest', sourceType: 'commonjs' },
    rules: BUG_GUARD_RULES
  }
];
