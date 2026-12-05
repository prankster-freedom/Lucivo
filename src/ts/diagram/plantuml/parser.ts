/* ==========================================================================
   PlantUML ユースケース図パーサー（DD-PLANTUML-011）
   依存ゼロ・行番号保持。未対応構文（skinparam / !include 等）は描画を止めず
   安全にスキップして警告として記録し、波括弧不一致などの致命的エラーのみ送出する。
   ========================================================================== */
import {
  PlantUmlSyntaxError,
  type ArrowHead,
  type ContainerKind,
  type DiagramDirection,
  type DirectionHint,
  type NodeKind,
  type NotePosition,
  type ParseWarning,
  type PlantUmlUseCaseModel,
  type RelationStyle,
  type UseCaseContainer,
  type UseCaseElement,
  type UseCaseNote,
  type UseCaseRelation
} from './types';

const CONTAINER_KINDS = new Set<ContainerKind>([
  'rectangle', 'package', 'boundary', 'node', 'cloud', 'database'
]);

const SKIP_DIRECTIVE_RE = /^(?:skinparam|!include|!theme|!pragma|!define|!definelong|!procedure|!function|!if|!else|!endif|hide|show|scale|header|footer|center|caption|legend|newpage|page|sprite|allowmixing|allow_mixing|together)\b/i;

function unescapeLabel(raw: string): string {
  return raw
    .replace(/\\n/g, '\n')
    .replace(/\\t/g, '  ')
    .replace(/\\"/g, '"')
    .trim();
}

function stripInlineComment(line: string): string {
  // 引用符の外側にある行コメント（' ...）を除去
  let inQuote = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"' && line[i - 1] !== '\\') {
      inQuote = !inQuote;
    } else if (!inQuote && ch === "'") {
      return line.slice(0, i);
    }
  }
  return line;
}

interface ParsedModifiers {
  rest: string;
  alias?: string;
  stereotype?: string;
  color?: string;
}

function extractModifiers(raw: string): ParsedModifiers {
  let rest = raw.trim();
  let stereotype: string | undefined;
  let color: string | undefined;
  let alias: string | undefined;

  // ステレオタイプ <<...>>
  const stereoMatch = /<<([^>]+)>>/.exec(rest);
  if (stereoMatch) {
    stereotype = stereoMatch[1].trim();
    rest = (rest.slice(0, stereoMatch.index) + ' ' + rest.slice(stereoMatch.index + stereoMatch[0].length)).trim();
  }

  // インライン色 #...（末尾または空白区切り）
  const colorMatch = /(?:^|\s)(#[0-9A-Za-z_]+)(?=\s|$)/.exec(rest);
  if (colorMatch) {
    color = colorMatch[1].trim();
    const start = colorMatch.index + (colorMatch[0].startsWith('#') ? 0 : 1);
    rest = (rest.slice(0, start) + ' ' + rest.slice(start + colorMatch[1].length)).trim();
  }

  // `as Alias`
  const asMatch = /\bas\s+("([^"]+)"|([A-Za-z0-9_.-]+))\s*$/i.exec(rest);
  if (asMatch) {
    alias = (asMatch[2] || asMatch[3]).trim();
    rest = rest.slice(0, asMatch.index).trim();
  }

  return { rest, alias, stereotype, color };
}

function unquote(s: string): string {
  const t = s.trim();
  if ((t.startsWith('"') && t.endsWith('"')) || (t.startsWith("'") && t.endsWith("'"))) {
    return unescapeLabel(t.slice(1, -1));
  }
  return unescapeLabel(t);
}

interface ParsedEndpoint {
  id: string;
  label: string;
  inferredKind: NodeKind | null;
}

function parseEndpointToken(raw: string): ParsedEndpoint | null {
  const s = raw.trim();
  if (!s) return null;
  // :Actor Name:
  if (s.startsWith(':') && s.endsWith(':') && s.length > 2) {
    const label = unescapeLabel(s.slice(1, -1));
    return { id: label, label, inferredKind: 'actor' };
  }
  // (Use Case Name)
  if (s.startsWith('(') && s.endsWith(')') && s.length > 2) {
    const label = unescapeLabel(s.slice(1, -1));
    return { id: label, label, inferredKind: 'usecase' };
  }
  // "Quoted Name"
  if (s.startsWith('"') && s.endsWith('"') && s.length > 2) {
    const label = unescapeLabel(s.slice(1, -1));
    return { id: label, label, inferredKind: null };
  }
  // Identifier
  if (/^[A-Za-z0-9_.\u3000-\u9FFF\uF900-\uFAFF\uFF00-\uFFEF-]+$/.test(s)) {
    return { id: s, label: s, inferredKind: null };
  }
  return null;
}

interface ParsedArrow {
  style: RelationStyle;
  startHead: ArrowHead;
  endHead: ArrowHead;
  directionHint: DirectionHint;
}

function parseArrowToken(raw: string): ParsedArrow | null {
  const s = raw.trim();
  if (!s) return null;

  let startHead: ArrowHead = 'none';
  let endHead: ArrowHead = 'none';
  let core = s;

  if (core.startsWith('<|')) {
    startHead = 'triangle';
    core = core.slice(2);
  } else if (core.startsWith('<')) {
    startHead = 'arrow';
    core = core.slice(1);
  }

  if (core.endsWith('|>')) {
    endHead = 'triangle';
    core = core.slice(0, -2);
  } else if (core.endsWith('>')) {
    endHead = 'arrow';
    core = core.slice(0, -1);
  }

  // 色指定等 `[#color]` を除去
  core = core.replace(/\[[^\]]*\]/g, '');

  // 方向ヒントを抽出（例: -left-, -right-, -up-, -down-, -l-, -r-, -u-, -d-）
  let directionHint: DirectionHint = null;
  const dirMatch = /(left|right|up|down|le|ri|do|l|r|u|d)/i.exec(core);
  if (dirMatch) {
    const token = dirMatch[1].toLowerCase();
    if (token === 'left' || token === 'le' || token === 'l') directionHint = 'left';
    else if (token === 'right' || token === 'ri' || token === 'r') directionHint = 'right';
    else if (token === 'up' || token === 'u') directionHint = 'up';
    else if (token === 'down' || token === 'do' || token === 'd') directionHint = 'down';
    core = core.slice(0, dirMatch.index) + core.slice(dirMatch.index + dirMatch[0].length);
  }

  // 残りは `-` または `.` のみであること
  if (!core || !/^[-.]+$/.test(core)) return null;
  const style: RelationStyle = core.includes('.') ? 'dashed' : 'solid';
  return { style, startHead, endHead, directionHint };
}

// 関係行のマッチ: <left> <arrow> <right> [: label]
// 左辺・右辺は `:Actor:`, `(UseCase)`, `"Quoted"`, または識別子
const ENDPOINT_SRC = '(?::[^:\\n]+:|\\([^()\\n]+\\)|"[^"\\n]+"|[A-Za-z0-9_.\\u3000-\\u9FFF\\uF900-\\uFAFF\\uFF00-\\uFFEF-]+)';
const ARROW_SRC = '(?:<\\|?[-.]+(?:\\[[^\\]]*\\])?(?:(?:left|right|up|down|le|ri|do|l|r|u|d)[-.]*)?|>|<\\|?[-.]+(?:\\[[^\\]]*\\])?[-.]*\\|?>|[-.]+(?:\\[[^\\]]*\\])?(?:(?:left|right|up|down|le|ri|do|l|r|u|d)[-.]*)?(?:\\|?>)?)';
const RELATION_LINE_RE = new RegExp(
  `^(${ENDPOINT_SRC})\\s+(${ARROW_SRC})\\s+(${ENDPOINT_SRC})(?:\\s*:\\s*(.+))?$`
);

export function parsePlantUmlUseCase(code: string): PlantUmlUseCaseModel {
  const normalized = code.replace(/\r\n?/g, '\n');
  const rawLines = normalized.split('\n');

  let title: string | undefined;
  let direction: DiagramDirection = 'LR';
  const elements: UseCaseElement[] = [];
  const elementMap = new Map<string, UseCaseElement>();
  const containers: UseCaseContainer[] = [];
  const containerMap = new Map<string, UseCaseContainer>();
  const relations: UseCaseRelation[] = [];
  const notes: UseCaseNote[] = [];
  const warnings: ParseWarning[] = [];

  const containerStack: string[] = [];
  let orderCounter = 0;
  let relCounter = 0;
  let noteCounter = 0;
  let autoContainerCounter = 0;

  let inBlockComment = false;
  let inTitleBlock = false;
  let titleLines: string[] = [];
  let inNoteBlock: { position: NotePosition; targetId: string | null; lines: string[] } | null = null;
  let skipBraceDepth = 0;
  let inLegendBlock = false;

  const ensureElement = (
    id: string,
    kind: NodeKind,
    label: string,
    opts?: { stereotype?: string; color?: string; containerId?: string | null; explicit?: boolean }
  ): UseCaseElement => {
    const existing = elementMap.get(id);
    if (existing) {
      if (opts?.explicit) {
        existing.kind = kind;
        existing.label = label;
        if (opts.stereotype) existing.stereotype = opts.stereotype;
        if (opts.color) existing.color = opts.color;
        if (opts.containerId !== undefined && existing.containerId === null) {
          existing.containerId = opts.containerId;
        }
      }
      return existing;
    }
    const el: UseCaseElement = {
      id,
      kind,
      label,
      stereotype: opts?.stereotype,
      color: opts?.color,
      containerId: opts?.containerId !== undefined ? opts.containerId : (containerStack[containerStack.length - 1] ?? null),
      order: orderCounter++
    };
    elements.push(el);
    elementMap.set(id, el);
    return el;
  };

  for (let i = 0; i < rawLines.length; i++) {
    const lineNo = i + 1;
    let line = rawLines[i];

    // ブロックコメント /' ... '/ の処理
    if (inBlockComment) {
      const endIdx = line.indexOf("'/");
      if (endIdx < 0) continue;
      line = line.slice(endIdx + 2);
      inBlockComment = false;
    }
    while (line.includes("/'")) {
      const startIdx = line.indexOf("/'");
      const endIdx = line.indexOf("'/", startIdx + 2);
      if (endIdx >= 0) {
        line = line.slice(0, startIdx) + line.slice(endIdx + 2);
      } else {
        line = line.slice(0, startIdx);
        inBlockComment = true;
        break;
      }
    }

    // 複数行タイトル
    if (inTitleBlock) {
      if (/^\s*end\s+title\s*$/i.test(line)) {
        title = titleLines.join('\n').trim();
        inTitleBlock = false;
        titleLines = [];
      } else {
        titleLines.push(line.trim());
      }
      continue;
    }

    // 複数行ノート
    if (inNoteBlock) {
      if (/^\s*end\s+note\s*$/i.test(line)) {
        notes.push({
          id: `note_${++noteCounter}`,
          text: unescapeLabel(inNoteBlock.lines.join('\n')),
          position: inNoteBlock.position,
          targetId: inNoteBlock.targetId,
          order: orderCounter++
        });
        inNoteBlock = null;
      } else {
        inNoteBlock.lines.push(line.trim());
      }
      continue;
    }

    // 複数行 legend スキップ
    if (inLegendBlock) {
      if (/^\s*end\s*legend\s*$/i.test(line)) {
        inLegendBlock = false;
      }
      continue;
    }

    const stripped = stripInlineComment(line).trim();
    if (!stripped) continue;

    // 未対応ブロック（skinparam ... { ... } 等）のスキップ
    if (skipBraceDepth > 0) {
      for (const ch of stripped) {
        if (ch === '{') skipBraceDepth++;
        else if (ch === '}') skipBraceDepth--;
      }
      continue;
    }

    // @startuml / @enduml
    if (/^@startuml\b/i.test(stripped) || /^@enduml\b/i.test(stripped)) {
      continue;
    }

    // 方向指定
    if (/^left\s+to\s+right\s+direction$/i.test(stripped)) {
      direction = 'LR';
      continue;
    }
    if (/^top\s+to\s+bottom\s+direction$/i.test(stripped)) {
      direction = 'TB';
      continue;
    }

    // タイトル
    if (/^title$/i.test(stripped)) {
      inTitleBlock = true;
      titleLines = [];
      continue;
    }
    const singleTitle = /^title\s+(.+)$/i.exec(stripped);
    if (singleTitle) {
      title = unquote(singleTitle[1]);
      continue;
    }

    // 未対応ディレクティブ
    if (SKIP_DIRECTIVE_RE.test(stripped)) {
      const keyword = stripped.split(/\s+/)[0];
      warnings.push({
        line: lineNo,
        message: `未対応構文 "${keyword}" をスキップしました`
      });
      if (/^legend\b/i.test(stripped) && !/end\s*legend/i.test(stripped)) {
        inLegendBlock = true;
      } else if (stripped.includes('{')) {
        for (const ch of stripped) {
          if (ch === '{') skipBraceDepth++;
          else if (ch === '}') skipBraceDepth--;
        }
      }
      continue;
    }

    // コンテナ終了 `}`
    if (stripped === '}') {
      if (containerStack.length === 0) {
        throw new PlantUmlSyntaxError('対応する開き波括弧 "{" がない閉じ波括弧 "}" があります', lineNo);
      }
      containerStack.pop();
      continue;
    }

    // コンテナ開始: rectangle / package / boundary / node / cloud / database ... {
    const containerMatch = /^(rectangle|package|boundary|node|cloud|database)\s+(.+?)\s*\{\s*$/i.exec(stripped);
    if (containerMatch) {
      const kind = containerMatch[1].toLowerCase() as ContainerKind;
      if (CONTAINER_KINDS.has(kind)) {
        const mod = extractModifiers(containerMatch[2]);
        const label = unquote(mod.rest || mod.alias || kind);
        const id = mod.alias || `__container_${++autoContainerCounter}`;
        const parentId = containerStack[containerStack.length - 1] ?? null;
        const container: UseCaseContainer = {
          id,
          kind,
          label,
          stereotype: mod.stereotype,
          color: mod.color,
          parentId,
          order: orderCounter++
        };
        containers.push(container);
        containerMap.set(id, container);
        containerStack.push(id);
        continue;
      }
    }

    // ノート（単行）: note left|right|top|bottom of <target> : <text>
    const noteInline = /^note\s+(left|right|top|bottom)\s+of\s+("([^"]+)"|([A-Za-z0-9_.\u3000-\u9FFF-]+))\s*:\s*(.+)$/i.exec(stripped);
    if (noteInline) {
      const pos = noteInline[1].toLowerCase() as NotePosition;
      const targetId = (noteInline[3] || noteInline[4]).trim();
      notes.push({
        id: `note_${++noteCounter}`,
        text: unescapeLabel(noteInline[5]),
        position: pos,
        targetId,
        order: orderCounter++
      });
      continue;
    }

    // ノート（複数行開始）: note left|right|top|bottom of <target>
    const noteMulti = /^note\s+(left|right|top|bottom)\s+of\s+("([^"]+)"|([A-Za-z0-9_.\u3000-\u9FFF-]+))\s*$/i.exec(stripped);
    if (noteMulti) {
      inNoteBlock = {
        position: noteMulti[1].toLowerCase() as NotePosition,
        targetId: (noteMulti[3] || noteMulti[4]).trim(),
        lines: []
      };
      continue;
    }

    // 浮動ノート: note "text" as N1
    const floatingNote = /^note\s+"([^"]+)"(?:\s+as\s+([A-Za-z0-9_.-]+))?\s*$/i.exec(stripped);
    if (floatingNote) {
      notes.push({
        id: floatingNote[2] || `note_${++noteCounter}`,
        text: unescapeLabel(floatingNote[1]),
        position: 'floating',
        targetId: null,
        order: orderCounter++
      });
      continue;
    }

    // actor 宣言
    const actorMatch = /^actor\s+(.+)$/i.exec(stripped);
    if (actorMatch) {
      const mod = extractModifiers(actorMatch[1]);
      let rawName = mod.rest;
      if (rawName.startsWith(':') && rawName.endsWith(':') && rawName.length > 2) {
        rawName = rawName.slice(1, -1);
      }
      const label = unquote(rawName || mod.alias || 'Actor');
      const id = mod.alias || label;
      ensureElement(id, 'actor', label, {
        stereotype: mod.stereotype,
        color: mod.color,
        explicit: true
      });
      continue;
    }

    // usecase 宣言
    const usecaseMatch = /^usecase\s+(.+)$/i.exec(stripped);
    if (usecaseMatch) {
      const mod = extractModifiers(usecaseMatch[1]);
      let rawName = mod.rest;
      if (rawName.startsWith('(') && rawName.endsWith(')') && rawName.length > 2) {
        rawName = rawName.slice(1, -1);
      }
      const label = unquote(rawName || mod.alias || 'UseCase');
      const id = mod.alias || label;
      ensureElement(id, 'usecase', label, {
        stereotype: mod.stereotype,
        color: mod.color,
        explicit: true
      });
      continue;
    }

    // 短縮記法アクター宣言: :Actor Name: [as Alias] [<<stereo>>] [#color]
    const shortActorMatch = /^:([^:\n]+):(.*)$/.exec(stripped);
    if (shortActorMatch && !RELATION_LINE_RE.test(stripped)) {
      const mod = extractModifiers(shortActorMatch[2]);
      const label = unescapeLabel(shortActorMatch[1]);
      const id = mod.alias || label;
      ensureElement(id, 'actor', label, {
        stereotype: mod.stereotype,
        color: mod.color,
        explicit: true
      });
      continue;
    }

    // 短縮記法ユースケース宣言: (Use Case Name) [as Alias] [<<stereo>>] [#color]
    const shortUcMatch = /^\(([^()\n]+)\)(.*)$/.exec(stripped);
    if (shortUcMatch && !RELATION_LINE_RE.test(stripped)) {
      const mod = extractModifiers(shortUcMatch[2]);
      const label = unescapeLabel(shortUcMatch[1]);
      const id = mod.alias || label;
      ensureElement(id, 'usecase', label, {
        stereotype: mod.stereotype,
        color: mod.color,
        explicit: true
      });
      continue;
    }

    // 関係線
    const relMatch = RELATION_LINE_RE.exec(stripped);
    if (relMatch) {
      const leftEp = parseEndpointToken(relMatch[1]);
      const arrow = parseArrowToken(relMatch[2]);
      const rightEp = parseEndpointToken(relMatch[3]);
      if (leftEp && arrow && rightEp) {
        // コンテナ ID 参照でない場合は要素を自動登録
        if (!containerMap.has(leftEp.id) && !elementMap.has(leftEp.id)) {
          ensureElement(leftEp.id, leftEp.inferredKind ?? 'usecase', leftEp.label, { containerId: null });
        }
        if (!containerMap.has(rightEp.id) && !elementMap.has(rightEp.id)) {
          ensureElement(rightEp.id, rightEp.inferredKind ?? 'usecase', rightEp.label, { containerId: null });
        }
        relations.push({
          id: `rel_${++relCounter}`,
          from: leftEp.id,
          to: rightEp.id,
          style: arrow.style,
          startHead: arrow.startHead,
          endHead: arrow.endHead,
          label: relMatch[4] ? unescapeLabel(relMatch[4]) : undefined,
          directionHint: arrow.directionHint,
          line: lineNo
        });
        continue;
      }
    }

    // その他の未知行は描画を止めず警告として記録
    warnings.push({
      line: lineNo,
      message: `解釈できない構文をスキップしました: ${stripped.slice(0, 48)}`
    });
  }

  if (containerStack.length > 0) {
    throw new PlantUmlSyntaxError('閉じられていないコンテナブロック "{" があります', rawLines.length);
  }
  if (inNoteBlock) {
    throw new PlantUmlSyntaxError('閉じられていない note ブロック（end note 欠落）があります', rawLines.length);
  }

  return {
    title,
    direction,
    elements,
    containers,
    relations,
    notes,
    warnings
  };
}
