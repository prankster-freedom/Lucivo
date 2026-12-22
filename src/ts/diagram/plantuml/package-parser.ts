/* ==========================================================================
   PlantUML パッケージ図パーサー（DD-PLANTUML-020, ARC-PLANTUML-002）
   ・行指向＋多段ネスト対応
   ・パッケージ／コンテナ（package, namespace, folder, frame, node, cloud, database, rectangle）
   ・内包要素（class, interface, abstract, enum, component, artifact, file 等）
   ・関係線（依存・関連・継承・実現・集約・コンポジション・方向ヒント・ラベル）
   ・ノート（付随・複数行・浮動）・未対応構文警告・波括弧不一致エラー
   ========================================================================== */
import { PlantUmlSyntaxError, type DiagramDirection, type DirectionHint, type NotePosition, type ParseWarning } from './types';
import type {
  PackageArrowHead,
  PackageContainer,
  PackageContainerKind,
  PackageElement,
  PackageElementKind,
  PackageNote,
  PackageRelation,
  PlantUmlPackageModel
} from './package-types';

const CONTAINER_KINDS = new Set<string>([
  'package',
  'namespace',
  'folder',
  'frame',
  'node',
  'cloud',
  'database',
  'rectangle'
]);

const ELEMENT_KINDS = new Set<string>([
  'class',
  'interface',
  'enum',
  'component',
  'artifact',
  'file',
  'entity',
  'object',
  'card',
  'collections'
]);

const UNSUPPORTED_DIRECTIVE_RE = /^(?:skinparam|!include|!theme|!define|!undef|!pragma|!procedure|!function|!if|!else|!endif|hide|show|scale|page|newpage|header|footer|legend|caption|pragma|set\s+namespaceSeparator|allowmixing|together|remove)\b/i;

function unescapeLabel(raw: string): string {
  return raw.replace(/\\n/g, '\n').trim();
}

function stripTrailingModifiers(rest: string): {
  core: string;
  stereotype?: string;
  color?: string;
} {
  let s = rest.trim();
  let color: string | undefined;
  let stereotype: string | undefined;

  for (let i = 0; i < 4; i++) {
    const colorMatch = s.match(/\s+(#\S+)\s*$/);
    if (colorMatch && !color) {
      color = colorMatch[1];
      s = s.slice(0, colorMatch.index).trim();
      continue;
    }
    const stereoMatch = s.match(/\s*<<([^>]+)>>\s*$/);
    if (stereoMatch && !stereotype) {
      stereotype = stereoMatch[1].trim();
      s = s.slice(0, stereoMatch.index).trim();
      continue;
    }
    break;
  }

  return { core: s, stereotype, color };
}

function parseDirectionHint(raw: string): DirectionHint {
  const lower = raw.toLowerCase();
  if (lower.includes('left') || /(?:^|[-.])l(?:[-.]|$)/.test(lower)) return 'left';
  if (lower.includes('right') || /(?:^|[-.])r(?:[-.]|$)/.test(lower)) return 'right';
  if (lower.includes('up') || /(?:^|[-.])u(?:[-.]|$)/.test(lower)) return 'up';
  if (lower.includes('down') || /(?:^|[-.])d(?:[-.]|$)/.test(lower)) return 'down';
  return null;
}

function parseArrowToken(token: string): {
  style: 'solid' | 'dashed';
  startHead: PackageArrowHead;
  endHead: PackageArrowHead;
  directionHint: DirectionHint;
} | null {
  const cleaned = token.replace(/\[[^\]]*\]/g, '').trim();
  if (!cleaned) return null;

  let startHead: PackageArrowHead = 'none';
  let endHead: PackageArrowHead = 'none';
  let body = cleaned;

  if (body.startsWith('<|')) {
    startHead = 'triangle';
    body = body.slice(2);
  } else if (body.startsWith('<')) {
    startHead = 'arrow';
    body = body.slice(1);
  } else if (body.startsWith('*')) {
    startHead = 'diamond';
    body = body.slice(1);
  } else if (body.startsWith('o')) {
    startHead = 'hollow-diamond';
    body = body.slice(1);
  }

  if (body.endsWith('|>')) {
    endHead = 'triangle';
    body = body.slice(0, -2);
  } else if (body.endsWith('>')) {
    endHead = 'arrow';
    body = body.slice(0, -1);
  } else if (body.endsWith('*')) {
    endHead = 'diamond';
    body = body.slice(0, -1);
  } else if (body.endsWith('o')) {
    endHead = 'hollow-diamond';
    body = body.slice(0, -1);
  }

  if (!/^[-.]+(?:(?:left|right|up|down|l|r|u|d)[-.]*)?$/i.test(body)) {
    return null;
  }

  const style: 'solid' | 'dashed' = body.includes('.') ? 'dashed' : 'solid';
  const directionHint = parseDirectionHint(body);
  return { style, startHead, endHead, directionHint };
}

function stripBlockCommentsPreservingLines(input: string): string[] {
  const normalized = input.replace(/\r\n?/g, '\n');
  const lines = normalized.split('\n');
  const out: string[] = [];
  let inBlockComment = false;

  for (const rawLine of lines) {
    let line = rawLine;
    let result = '';
    while (line.length > 0) {
      if (inBlockComment) {
        const endIdx = line.indexOf("'/");
        if (endIdx === -1) {
          line = '';
        } else {
          inBlockComment = false;
          line = line.slice(endIdx + 2);
        }
      } else {
        const startIdx = line.indexOf("/'");
        if (startIdx === -1) {
          result += line;
          line = '';
        } else {
          result += line.slice(0, startIdx);
          inBlockComment = true;
          line = line.slice(startIdx + 2);
        }
      }
    }
    out.push(result);
  }
  return out;
}

function parseNameAndAlias(core: string): { label: string; alias: string } | null {
  const trimmed = core.trim();
  if (!trimmed) return null;

  // "表示名" as Alias
  const quotedAs = trimmed.match(/^"([^"]+)"\s+as\s+([A-Za-z_][\w.-]*)$/i);
  if (quotedAs) {
    return { label: unescapeLabel(quotedAs[1]), alias: quotedAs[2] };
  }
  // [表示名] as Alias
  const bracketAs = trimmed.match(/^\[([^\]]+)\]\s+as\s+([A-Za-z_][\w.-]*)$/i);
  if (bracketAs) {
    return { label: unescapeLabel(bracketAs[1]), alias: bracketAs[2] };
  }
  // Ident as "表示名" / Ident as Alias
  const identAs = trimmed.match(/^([A-Za-z_][\w.-]*)\s+as\s+(?:"([^"]+)"|([A-Za-z_][\w.-]*))$/i);
  if (identAs) {
    if (identAs[2]) return { label: unescapeLabel(identAs[2]), alias: identAs[1] };
    return { label: identAs[1], alias: identAs[3] };
  }
  // "表示名" のみ
  const quotedOnly = trimmed.match(/^"([^"]+)"$/);
  if (quotedOnly) {
    const label = unescapeLabel(quotedOnly[1]);
    return { label, alias: label };
  }
  // [表示名] のみ
  const bracketOnly = trimmed.match(/^\[([^\]]+)\]$/);
  if (bracketOnly) {
    const label = unescapeLabel(bracketOnly[1]);
    return { label, alias: label };
  }
  // 識別子のみ（ドット区切りパッケージ名 com.example.core も許可）
  if (/^[A-Za-z_][\w.-]*$/.test(trimmed)) {
    return { label: trimmed, alias: trimmed };
  }
  // スペースを含む裸名
  return { label: trimmed, alias: trimmed };
}

function parseEndpointToken(raw: string): { id: string; label: string; isBracket: boolean } {
  const trimmed = raw.trim();
  const quoted = trimmed.match(/^"([^"]+)"$/);
  if (quoted) {
    const label = unescapeLabel(quoted[1]);
    return { id: label, label, isBracket: false };
  }
  const bracket = trimmed.match(/^\[([^\]]+)\]$/);
  if (bracket) {
    const label = unescapeLabel(bracket[1]);
    return { id: label, label, isBracket: true };
  }
  return { id: trimmed, label: trimmed, isBracket: false };
}

/**
 * PlantUML パッケージ図ソースを解析して内部モデルへ変換する（DD-PLANTUML-020）。
 */
export function parsePlantUmlPackage(code: string): PlantUmlPackageModel {
  const lines = stripBlockCommentsPreservingLines(code || '');
  let title: string | undefined;
  let direction: DiagramDirection = 'TB';

  const containers: PackageContainer[] = [];
  const containerById = new Map<string, PackageContainer>();
  const containerByLabel = new Map<string, PackageContainer>();

  const elements: PackageElement[] = [];
  const elementById = new Map<string, PackageElement>();
  const elementByLabel = new Map<string, PackageElement>();

  const relations: PackageRelation[] = [];
  const notes: PackageNote[] = [];
  const warnings: ParseWarning[] = [];

  const containerStack: string[] = [];
  let skipBraceDepth = 0;
  let inMultilineTitle = false;
  let titleLines: string[] = [];
  let inMultilineNote: { position: NotePosition; targetId: string | null; lines: string[] } | null = null;
  let inLegend = false;
  let orderCounter = 0;

  const currentContainerId = (): string | null =>
    containerStack.length > 0 ? containerStack[containerStack.length - 1] : null;

  const registerContainer = (
    kind: PackageContainerKind,
    label: string,
    alias: string,
    stereotype?: string,
    color?: string
  ): PackageContainer => {
    const existing = containerById.get(alias);
    if (existing) {
      if (label && existing.label === existing.id) existing.label = label;
      if (stereotype && !existing.stereotype) existing.stereotype = stereotype;
      if (color && !existing.color) existing.color = color;
      return existing;
    }
    const c: PackageContainer = {
      id: alias,
      kind,
      label: label || alias,
      ...(stereotype ? { stereotype } : {}),
      ...(color ? { color } : {}),
      parentId: currentContainerId(),
      order: orderCounter++
    };
    containers.push(c);
    containerById.set(c.id, c);
    if (!containerByLabel.has(c.label)) containerByLabel.set(c.label, c);
    return c;
  };

  const registerElement = (
    kind: PackageElementKind,
    label: string,
    alias: string,
    stereotype?: string,
    color?: string
  ): PackageElement => {
    const existing = elementById.get(alias);
    if (existing) {
      if (kind !== 'generic' && existing.kind === 'generic') existing.kind = kind;
      if (label && existing.label === existing.id) existing.label = label;
      if (stereotype && !existing.stereotype) existing.stereotype = stereotype;
      if (color && !existing.color) existing.color = color;
      if (existing.containerId === null && currentContainerId() !== null) {
        existing.containerId = currentContainerId();
      }
      return existing;
    }
    const el: PackageElement = {
      id: alias,
      kind,
      label: label || alias,
      ...(stereotype ? { stereotype } : {}),
      ...(color ? { color } : {}),
      containerId: currentContainerId(),
      order: orderCounter++
    };
    elements.push(el);
    elementById.set(el.id, el);
    if (!elementByLabel.has(el.label)) elementByLabel.set(el.label, el);
    return el;
  };

  const resolveOrCreateEntityId = (rawToken: string): string => {
    const parsed = parseEndpointToken(rawToken);
    if (containerById.has(parsed.id)) return parsed.id;
    const cByLabel = containerByLabel.get(parsed.label);
    if (cByLabel) return cByLabel.id;
    if (elementById.has(parsed.id)) return parsed.id;
    const eByLabel = elementByLabel.get(parsed.label);
    if (eByLabel) return eByLabel.id;
    const created = registerElement(parsed.isBracket ? 'component' : 'generic', parsed.label, parsed.id);
    return created.id;
  };

  for (let i = 0; i < lines.length; i++) {
    const lineNo = i + 1;
    const trimmed = lines[i].trim();

    if (inLegend) {
      if (/^end\s+legend\b/i.test(trimmed)) inLegend = false;
      continue;
    }

    if (inMultilineTitle) {
      if (/^end\s+title\b/i.test(trimmed)) {
        title = titleLines.join('\n').trim();
        inMultilineTitle = false;
        titleLines = [];
      } else {
        titleLines.push(trimmed);
      }
      continue;
    }

    if (inMultilineNote) {
      if (/^end\s+note\b/i.test(trimmed)) {
        notes.push({
          id: `note_${notes.length + 1}`,
          text: inMultilineNote.lines.join('\n').trim(),
          position: inMultilineNote.position,
          targetId: inMultilineNote.targetId,
          order: orderCounter++
        });
        inMultilineNote = null;
      } else {
        inMultilineNote.lines.push(trimmed);
      }
      continue;
    }

    if (skipBraceDepth > 0) {
      const opens = (trimmed.match(/\{/g) || []).length;
      const closes = (trimmed.match(/\}/g) || []).length;
      skipBraceDepth = Math.max(0, skipBraceDepth + opens - closes);
      continue;
    }

    if (!trimmed || trimmed.startsWith("'")) continue;
    if (/^@startuml\b/i.test(trimmed) || /^@enduml\b/i.test(trimmed)) continue;

    // 方向指定
    if (/^left\s+to\s+right\s+direction\b/i.test(trimmed)) {
      direction = 'LR';
      continue;
    }
    if (/^top\s+to\s+bottom\s+direction\b/i.test(trimmed)) {
      direction = 'TB';
      continue;
    }

    // タイトル
    if (/^title$/i.test(trimmed)) {
      inMultilineTitle = true;
      titleLines = [];
      continue;
    }
    const titleSingle = trimmed.match(/^title\s+(.+)$/i);
    if (titleSingle) {
      title = unescapeLabel(titleSingle[1]);
      continue;
    }

    // 未対応ディレクティブ
    if (UNSUPPORTED_DIRECTIVE_RE.test(trimmed)) {
      const directiveName = trimmed.split(/\s+/)[0];
      warnings.push({ line: lineNo, message: `未対応ディレクティブ "${directiveName}" をスキップしました` });
      if (/^legend\b/i.test(trimmed)) {
        inLegend = true;
      } else if (trimmed.includes('{') && !trimmed.includes('}')) {
        skipBraceDepth = 1;
      }
      continue;
    }

    // 閉じ波括弧
    if (trimmed === '}') {
      if (containerStack.length === 0) {
        throw new PlantUmlSyntaxError('対応する開き波括弧 "{" がない "}" があります', lineNo);
      }
      containerStack.pop();
      continue;
    }

    // ノート（1行・複数行・浮動）
    const noteInline = trimmed.match(/^note\s+(left|right|top|bottom)\s+of\s+("[^"]+"|\[[^\]]+\]|[A-Za-z_][\w.-]*)\s*:\s*(.+)$/i);
    if (noteInline) {
      const pos = noteInline[1].toLowerCase() as NotePosition;
      const targetId = resolveOrCreateEntityId(noteInline[2]);
      notes.push({
        id: `note_${notes.length + 1}`,
        text: unescapeLabel(noteInline[3]),
        position: pos,
        targetId,
        order: orderCounter++
      });
      continue;
    }
    const noteMulti = trimmed.match(/^note\s+(left|right|top|bottom)\s+of\s+("[^"]+"|\[[^\]]+\]|[A-Za-z_][\w.-]*)\s*$/i);
    if (noteMulti) {
      inMultilineNote = {
        position: noteMulti[1].toLowerCase() as NotePosition,
        targetId: resolveOrCreateEntityId(noteMulti[2]),
        lines: []
      };
      continue;
    }
    const noteFloat = trimmed.match(/^note\s+"([^"]+)"\s+as\s+([A-Za-z_][\w.-]*)$/i);
    if (noteFloat) {
      notes.push({
        id: noteFloat[2],
        text: unescapeLabel(noteFloat[1]),
        position: 'floating',
        targetId: null,
        order: orderCounter++
      });
      continue;
    }

    // 関係線判定（宣言キーワードより先に誤認しないよう、先頭が宣言キーワードでない場合を評価）
    const firstWord = trimmed.split(/\s+/)[0].toLowerCase();
    const startsWithDeclKeyword =
      CONTAINER_KINDS.has(firstWord)
      || ELEMENT_KINDS.has(firstWord)
      || firstWord === 'abstract';

    // コンテナ宣言（`package ... {`、同一行 `package ... { ... }`、または単体 `package ...`）
    if (CONTAINER_KINDS.has(firstWord)) {
      const inlineBlockMatch = trimmed.match(/\{([^{}]*)\}\s*$/);
      const hasOpenBrace = !inlineBlockMatch && trimmed.endsWith('{');
      let rest = trimmed.slice(firstWord.length).trim();
      let inlineInner = '';
      if (inlineBlockMatch) {
        inlineInner = inlineBlockMatch[1].trim();
        rest = rest.slice(0, rest.lastIndexOf('{')).trim();
      } else if (hasOpenBrace) {
        rest = rest.slice(0, -1).trim();
      }
      const { core, stereotype, color } = stripTrailingModifiers(rest);
      const parsedName = parseNameAndAlias(core);
      if (parsedName) {
        // コンテナ内で `node` / `database` / `rectangle` が `{` なしで宣言された場合は要素として扱う
        if (
          !hasOpenBrace
          && !inlineBlockMatch
          && (firstWord === 'node' || firstWord === 'database' || firstWord === 'rectangle')
          && currentContainerId() !== null
        ) {
          registerElement(firstWord as PackageElementKind, parsedName.label, parsedName.alias, stereotype, color);
          continue;
        }
        const container = registerContainer(
          firstWord as PackageContainerKind,
          parsedName.label,
          parsedName.alias,
          stereotype,
          color
        );
        if (hasOpenBrace) {
          containerStack.push(container.id);
        } else if (inlineBlockMatch && inlineInner) {
          containerStack.push(container.id);
          const subStmts = inlineInner.split(';').map(s => s.trim()).filter(Boolean);
          for (const sub of subStmts) {
            const subFirst = sub.split(/\s+/)[0].toLowerCase();
            if (ELEMENT_KINDS.has(subFirst)) {
              const subRest = sub.slice(subFirst.length).trim();
              const subMod = stripTrailingModifiers(subRest);
              const subName = parseNameAndAlias(subMod.core);
              if (subName) {
                registerElement(subFirst as PackageElementKind, subName.label, subName.alias, subMod.stereotype, subMod.color);
              }
            }
          }
          containerStack.pop();
        }
        continue;
      }
    }

    // 要素宣言（`class`, `abstract class`, `interface`, `enum`, `component`, `artifact`, `file` 等）
    const abstractMatch = trimmed.match(/^abstract\s+(?:class\s+)?(.+)$/i);
    if (abstractMatch) {
      let rest = abstractMatch[1].trim();
      const hasEmptyBlock = /\{\s*\}$/.test(rest);
      const hasOpenBrace = !hasEmptyBlock && rest.endsWith('{');
      if (hasEmptyBlock) rest = rest.replace(/\{\s*\}$/, '').trim();
      else if (hasOpenBrace) rest = rest.slice(0, -1).trim();
      const { core, stereotype, color } = stripTrailingModifiers(rest);
      const parsedName = parseNameAndAlias(core);
      if (parsedName) {
        registerElement('abstract', parsedName.label, parsedName.alias, stereotype, color);
        if (hasOpenBrace) skipBraceDepth = 1;
        continue;
      }
    }

    if (ELEMENT_KINDS.has(firstWord)) {
      let rest = trimmed.slice(firstWord.length).trim();
      const hasEmptyBlock = /\{\s*\}$/.test(rest);
      const hasOpenBrace = !hasEmptyBlock && rest.endsWith('{');
      if (hasEmptyBlock) rest = rest.replace(/\{\s*\}$/, '').trim();
      else if (hasOpenBrace) rest = rest.slice(0, -1).trim();
      const { core, stereotype, color } = stripTrailingModifiers(rest);
      const parsedName = parseNameAndAlias(core);
      if (parsedName) {
        registerElement(firstWord as PackageElementKind, parsedName.label, parsedName.alias, stereotype, color);
        if (hasOpenBrace) skipBraceDepth = 1;
        continue;
      }
    }

    // 短縮コンポーネント宣言 `[Component Name] as Alias <<stereo>> #color`
    const shortComp = trimmed.match(/^(\[[^\]]+\])(?:\s+as\s+([A-Za-z_][\w.-]*))?(.*)$/);
    if (shortComp && !/^\s*(?:<\|?|[o*])?[-.]/.test(shortComp[3].trim())) {
      const rawLabel = shortComp[1].slice(1, -1);
      const label = unescapeLabel(rawLabel);
      const alias = shortComp[2] || label;
      const { stereotype, color } = stripTrailingModifiers(shortComp[3]);
      registerElement('component', label, alias, stereotype, color);
      continue;
    }

    // 関係線: `<left> <arrow> <right> [: label]`
    if (!startsWithDeclKeyword) {
      const relMatch = trimmed.match(
        /^("[^"]+"|\[[^\]]+\]|[A-Za-z_][\w.-]*)\s+((?:<\||<|\*|o)?[-.]+(?:\[[^\]]*\])?(?:(?:left|right|up|down|l|r|u|d)[-.]*)?(?:\|>|>|\*|o)?)\s+("[^"]+"|\[[^\]]+\]|[A-Za-z_][\w.-]*)(?:\s*:\s*(.+))?$/i
      );
      if (relMatch) {
        const arrowInfo = parseArrowToken(relMatch[2]);
        if (arrowInfo) {
          const fromId = resolveOrCreateEntityId(relMatch[1]);
          const toId = resolveOrCreateEntityId(relMatch[3]);
          const label = relMatch[4] ? unescapeLabel(relMatch[4]) : undefined;
          relations.push({
            id: `rel_${relations.length + 1}`,
            from: fromId,
            to: toId,
            style: arrowInfo.style,
            startHead: arrowInfo.startHead,
            endHead: arrowInfo.endHead,
            ...(label ? { label } : {}),
            directionHint: arrowInfo.directionHint,
            line: lineNo
          });
          continue;
        }
      }
    }

    // 未解釈行はスキップ警告として記録
    warnings.push({ line: lineNo, message: `未対応構文 "${trimmed.slice(0, 48)}" をスキップしました` });
  }

  if (containerStack.length > 0) {
    throw new PlantUmlSyntaxError(
      `パッケージ / コンテナの閉じ波括弧 "}" が ${containerStack.length} 個不足しています`,
      lines.length
    );
  }

  return {
    ...(title ? { title } : {}),
    direction,
    containers,
    elements,
    relations,
    notes,
    warnings
  };
}
