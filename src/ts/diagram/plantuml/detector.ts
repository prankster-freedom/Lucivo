/* ==========================================================================
   PlantUML ユースケース図・パッケージ図の軽量判定器（DD-PLANTUML-010, ARC-PLANTUML-001）
   app.js に同梱されるため依存ゼロ・高速に動作させ、対応図種と判定された
   ブロックのみ js/plantuml.js による描画対象とする。
   ========================================================================== */
import { parseFenceInfoString } from '../core/info-string';

const PLANTUML_LANG_RE = /^(?:plantuml|puml)$/i;

export type PlantUmlDiagramKind = 'usecase' | 'package';

export interface PlantUmlInfoString {
  lang: 'plantuml' | 'puml';
  layoutPath?: string;
  diagramId?: string;
}

/**
 * コードフェンスの言語識別子が PlantUML（plantuml / puml）かを判定する。
 */
export function isPlantUmlInfoString(lang: string | undefined | null): boolean {
  if (!lang) return false;
  const first = String(lang).trim().split(/\s+/)[0];
  return PLANTUML_LANG_RE.test(first);
}

/**
 * PlantUML コードフェンスの info string を解析し、layout= / id= 属性を抽出する（DD-PLANTUML-010）。
 */
export function parsePlantUmlInfoString(rawLang: string | undefined | null): PlantUmlInfoString | null {
  const parsed = parseFenceInfoString(rawLang);
  if (!parsed || !PLANTUML_LANG_RE.test(parsed.lang)) return null;
  const lang = parsed.lang === 'puml' ? 'puml' : 'plantuml';
  const layoutPath = parsed.attrs.layout;
  const diagramId = parsed.attrs.id;
  return {
    lang,
    ...(layoutPath ? { layoutPath } : {}),
    ...(diagramId ? { diagramId } : {})
  };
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

// シーケンス図・状態図・アクティビティ図などユースケース図・パッケージ図共通の非対応シグナル
const COMMON_NON_TARGET_PATTERNS: RegExp[] = [
  /^\s*(?:participant|control|entity|collections|queue)\s+(?:"[^"]*"|[A-Za-z0-9_]+)(?:\s+as\s+\S+)?\s*$/im,
  /^\s*participant\b/im,
  /^\s*(?:autonumber|activate|deactivate|destroy|ref\s+over)\b/im,
  /^\s*(?:alt|else|opt|loop|par|break|critical|group)\s+\S/im,
  /^\s*==.+==\s*$/m,
  /^\s*state\s+(?:"[^"]*"|\S+)/im,
  /\[\*\]\s*-+>/m,
  /-+>\s*\[\*\]/m,
  /^\s*(?:start|stop|detach|endif|endwhile|repeat\s+while)\s*$/im,
  /^\s*:[^:\n]+;\s*$/m
];

// ユースケース図特有の除外シグナル（クラス図・コンポーネント図・シーケンス boundary）
const NON_USECASE_ONLY_PATTERNS: RegExp[] = [
  /^\s*boundary\s+(?:"[^"]*"|[A-Za-z0-9_]+)(?:\s+as\s+\S+)?\s*$/im,
  /^\s*(?:abstract\s+)?(?:class|interface|enum|annotation|struct|protocol|metaclass|stereotype)\s+\S/im,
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

// パッケージ図の強いシグナル
const PACKAGE_PRIMARY_DECL_RE = /^\s*(?:package|namespace|folder|frame)\s+(?:"[^"]+"|[^\s{]+)/im;
// クラス詳細図のメンバ定義本体（`class Foo { ... 非空行 ... }`）
const CLASS_BODY_MEMBER_RE = /^\s*(?:abstract\s+)?(?:class|interface|enum|struct|protocol|annotation)\s+[^\n{]*\{\s*\n[\s\S]*?[+\-#~]\s*\S/im;

/**
 * PlantUML コードが「ユースケース図」であるかを判定する。
 * シーケンス図・クラス図・状態図・アクティビティ図・パッケージ図等は false を返す。
 */
export function isPlantUmlUseCaseDiagram(code: string): boolean {
  if (!code || !code.trim()) return false;
  const cleaned = stripPlantUmlComments(code);

  if (NON_UML_START_RE.test(cleaned)) return false;

  for (const re of COMMON_NON_TARGET_PATTERNS) {
    if (re.test(cleaned)) return false;
  }
  for (const re of NON_USECASE_ONLY_PATTERNS) {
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

/**
 * PlantUML コードが「パッケージ図」であるかを判定する（DD-PLANTUML-010）。
 */
export function isPlantUmlPackageDiagram(code: string): boolean {
  if (!code || !code.trim()) return false;
  const cleaned = stripPlantUmlComments(code);

  if (NON_UML_START_RE.test(cleaned)) return false;
  for (const re of COMMON_NON_TARGET_PATTERNS) {
    if (re.test(cleaned)) return false;
  }
  // ユースケース図はユースケース図エンジンへ委譲
  if (isPlantUmlUseCaseDiagram(code)) return false;
  // メンバ定義本体を持つ純粋なクラス詳細図は対象外
  if (CLASS_BODY_MEMBER_RE.test(cleaned)) return false;

  return PACKAGE_PRIMARY_DECL_RE.test(cleaned);
}

/**
 * PlantUML コードの対応図種を判定する（'usecase' | 'package' | null）。
 */
export function detectPlantUmlDiagramKind(code: string): PlantUmlDiagramKind | null {
  if (isPlantUmlUseCaseDiagram(code)) return 'usecase';
  if (isPlantUmlPackageDiagram(code)) return 'package';
  return null;
}
