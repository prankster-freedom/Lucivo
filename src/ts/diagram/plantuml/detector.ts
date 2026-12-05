/* ==========================================================================
   PlantUML ユースケース図の軽量判定器（DD-PLANTUML-010, ARC-PLANTUML-001）
   app.js に同梱されるため依存ゼロ・高速に動作させ、ユースケース図と判定された
   ブロックのみ js/plantuml.js による描画対象とする。
   ========================================================================== */

const PLANTUML_LANG_RE = /^(?:plantuml|puml)$/i;

/**
 * コードフェンスの言語識別子が PlantUML（plantuml / puml）かを判定する。
 */
export function isPlantUmlInfoString(lang: string | undefined | null): boolean {
  if (!lang) return false;
  const first = String(lang).trim().split(/\s+/)[0];
  return PLANTUML_LANG_RE.test(first);
}

/**
 * 判定用にブロックコメント（/' ... '/）と行コメント（' ...）を除去する。
 */
function stripPlantUmlComments(code: string): string {
  const withoutBlock = code.replace(/\/'[\s\S]*?'\//g, '\n');
  return withoutBlock
    .split(/\r?\n/)
    .map(line => (line.trimStart().startsWith("'") ? '' : line))
    .join('\n');
}

// @startuml 以外の明確な非 UML 宣言
const NON_UML_START_RE = /^\s*@start(?:gantt|mindmap|wbs|json|yaml|ditaa|salt|math|latex|ebnf|regex|chronology|nwdiag|board|hcl|chen)\b/im;

// シーケンス図・クラス図・状態図・アクティビティ図など非ユースケース図の強いシグナル
const NON_USECASE_PATTERNS: RegExp[] = [
  /^\s*(?:participant|boundary|control|entity|collections|queue)\s+(?:"[^"]*"|[A-Za-z0-9_]+)(?:\s+as\s+\S+)?\s*$/im,
  /^\s*participant\b/im,
  /^\s*(?:autonumber|activate|deactivate|destroy|ref\s+over)\b/im,
  /^\s*(?:alt|else|opt|loop|par|break|critical|group)\s+\S/im,
  /^\s*==.+==\s*$/m,
  /^\s*(?:abstract\s+)?(?:class|interface|enum|annotation|struct|protocol|metaclass|stereotype)\s+\S/im,
  /^\s*state\s+(?:"[^"]*"|\S+)/im,
  /\[\*\]\s*-+>/m,
  /-+>\s*\[\*\]/m,
  /^\s*(?:start|stop|detach|endif|endwhile|repeat\s+while)\s*$/im,
  /^\s*:[^:\n]+;\s*$/m,
  /^\s*(?:component|interface)\s+\[[^\]]+\]/im,
  /^\s*\[[^\]\n]+\]\s*(?:[-.]+>?|<[-.]+)\s*\[[^\]\n]+\]/m
];

// ユースケース図の強いシグナル
const USECASE_KEYWORD_RE = /^\s*usecase\b/im;
const ACTOR_KEYWORD_RE = /^\s*actor\b/im;
const SHORT_USECASE_DECL_RE = /^\s*\([^()\n]+\)(?:\s+as\s+\S+|\s*<<[^>\n]+>>|\s*#[0-9A-Za-z_]+|\s*$)/im;
const SHORT_ACTOR_DECL_RE = /^\s*:[^:\n]+:(?:\s+as\s+\S+|\s*<<[^>\n]+>>|\s*#[0-9A-Za-z_]+|\s*$)/im;
const SHORT_USECASE_REL_RE = /(?:^|\s)(?::[^:\n]+:|\([^()\n]+\))\s*(?:<\|)?[-.]+(?:\[[^\]]*\])?(?:[a-z]+)?[-.]*(?:>|\|>)?\s*(?::[^:\n]+:|\([^()\n]+\)|[A-Za-z_][\w]*)/m;
const SHORT_USECASE_REL_REV_RE = /[A-Za-z_][\w]*\s*(?:<\|)?[-.]+(?:\[[^\]]*\])?(?:[a-z]+)?[-.]*(?:>|\|>)?\s*(?:\([^()\n]+\)|:[^:\n]+:)/m;
const CONTAINER_BLOCK_RE = /^\s*(?:rectangle|package|boundary|node|cloud|database)\b[^\n]*\{/im;
const ASSOC_LINE_RE = /^\s*(?::[^:\n]+:|"[^"]*"|[A-Za-z_][\w]*)\s*(?:<\|--|--\|>|--|\.\.>|<\.\.)\s*(?:\([^()\n]+\)|"[^"]*"|[A-Za-z_][\w]*)/m;

/**
 * PlantUML コードが「ユースケース図」であるかを判定する。
 * シーケンス図・クラス図・状態図・アクティビティ図等は false を返す。
 */
export function isPlantUmlUseCaseDiagram(code: string): boolean {
  if (!code || !code.trim()) return false;
  const cleaned = stripPlantUmlComments(code);

  if (NON_UML_START_RE.test(cleaned)) return false;

  // `boundary` はユースケース図では `boundary "名称" {` のように波括弧付きコンテナで使われるため、
  // 波括弧を持たないシーケンス図の `boundary Foo` のみを除外する（NON_USECASE_PATTERNS[0] で対応済み）
  for (const re of NON_USECASE_PATTERNS) {
    if (re.test(cleaned)) return false;
  }

  // 明確なユースケース宣言または短縮記法がある場合
  if (
    USECASE_KEYWORD_RE.test(cleaned)
    || SHORT_USECASE_DECL_RE.test(cleaned)
    || SHORT_USECASE_REL_RE.test(cleaned)
    || SHORT_USECASE_REL_REV_RE.test(cleaned)
  ) {
    return true;
  }

  // actor とコンテナまたは関連線（-- / ..> / <|--）の組み合わせ（シーケンス図要素は上で除外済み）
  if (
    (ACTOR_KEYWORD_RE.test(cleaned) || SHORT_ACTOR_DECL_RE.test(cleaned))
    && (CONTAINER_BLOCK_RE.test(cleaned) || ASSOC_LINE_RE.test(cleaned))
  ) {
    return true;
  }

  return false;
}
