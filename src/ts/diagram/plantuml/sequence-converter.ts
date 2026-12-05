/* ==========================================================================
   PlantUML シーケンス図判定 & Mermaid sequenceDiagram 変換器（DD-PLANTUML-015）
   ・Mermaid 未対応文法がある場合は行番号・理由の一覧を返し変換不可とする
   ・未対応文法がない場合のみ Mermaid sequenceDiagram コードを生成する
   ========================================================================== */
import { isPlantUmlUseCaseDiagram } from './detector';

export interface SequenceUnsupportedItem {
  line: number;
  message: string;
}

export interface PlantUmlSequenceConversion {
  convertible: boolean;
  mermaidCode: string | null;
  unsupported: SequenceUnsupportedItem[];
}

function stripComments(code: string): string {
  const withoutBlock = code.replace(/\/'[\s\S]*?'\//g, '\n');
  return withoutBlock
    .split(/\r?\n/)
    .map(line => (line.trimStart().startsWith("'") ? '' : line))
    .join('\n');
}

const NON_UML_START_RE = /^\s*@start(?:gantt|mindmap|wbs|json|yaml|ditaa|salt|math|latex|ebnf|regex|chronology|nwdiag|board|hcl|chen)\b/im;
const NON_SEQ_PATTERNS: RegExp[] = [
  /^\s*usecase\b/im,
  /^\s*(?:abstract\s+)?(?:class|interface|enum|annotation|struct|protocol)\s+\S/im,
  /^\s*state\s+(?:"[^"]*"|\S+)/im,
  /\[\*\]\s*-+>/m,
  /-+>\s*\[\*\]/m,
  /^\s*(?:start|stop|detach|endif|endwhile|repeat\s+while)\s*$/im,
  /^\s*:[^:\n]+;\s*$/m
];

const SEQ_STRONG_RE = /^\s*(?:participant|autonumber|activate|deactivate|boundary|control|entity|collections|queue)\b|^\s*==.+==\s*$/im;
const SEQ_MSG_RE = /^\s*(?:"[^"]+"|[A-Za-z0-9_.\u3000-\u9FFF-]+)\s*(?:<-{1,2}|-{1,2}>>?)\s*(?:"[^"]+"|[A-Za-z0-9_.\u3000-\u9FFF-]+)\s*:/m;

/**
 * PlantUML コードがシーケンス図であるかを判定する（ユースケース図は除外）。
 */
export function isPlantUmlSequenceDiagram(code: string): boolean {
  if (!code || !code.trim()) return false;
  if (isPlantUmlUseCaseDiagram(code)) return false;

  const cleaned = stripComments(code);
  if (NON_UML_START_RE.test(cleaned)) return false;
  for (const re of NON_SEQ_PATTERNS) {
    if (re.test(cleaned)) return false;
  }

  return SEQ_STRONG_RE.test(cleaned) || SEQ_MSG_RE.test(cleaned);
}

const UNSUPPORTED_KEYWORD_RE = /^(?:skinparam|!include|!theme|!pragma|!define|!definelong|!procedure|!function|!if|!else|!endif|hide|show|scale|header|footer|center|caption|legend|newpage|page|sprite|group|ref\s+over|boundary|control|entity|database|collections|queue|box|end\s+box|create|destroy|return|hnote|rnote)\b/i;

function unquote(raw: string): string {
  const s = raw.trim();
  if ((s.startsWith('"') && s.endsWith('"')) || (s.startsWith("'") && s.endsWith("'"))) {
    return s.slice(1, -1);
  }
  return s;
}

function sanitizeMermaidText(raw: string): string {
  return raw
    .replace(/\\n/g, '<br/>')
    .replace(/\r?\n/g, '<br/>')
    .trim();
}

function sanitizeParticipantId(raw: string): string {
  return unquote(raw).trim();
}

interface ParsedMessage {
  from: string;
  to: string;
  arrow: string;
  text: string;
}

const MESSAGE_RE = /^("([^"]+)"|([A-Za-z0-9_.\u3000-\u9FFF-]+))\s*(<--|<--|<-|-->x|-x|-->o|->o|-->>|->>|-->|->)\s*("([^"]+)"|([A-Za-z0-9_.\u3000-\u9FFF-]+))(\s*(?:\+\+|--))?(?:\s*:\s*(.*))?$/;
const COLORED_ARROW_RE = /^\s*(?:"[^"]+"|[A-Za-z0-9_.\u3000-\u9FFF-]+)\s*<?-\[[^\]]+\]-?>?/;

function parseSequenceMessage(line: string): ParsedMessage | null {
  const m = MESSAGE_RE.exec(line);
  if (!m) return null;

  let from = sanitizeParticipantId(m[2] || m[3]);
  const rawArrow = m[4];
  let to = sanitizeParticipantId(m[6] || m[7]);
  const actMod = (m[8] || '').trim();
  const text = sanitizeMermaidText(m[9] || '');

  let arrow = '->>';
  if (rawArrow === '->' || rawArrow === '->>') {
    arrow = '->>';
  } else if (rawArrow === '-->' || rawArrow === '-->>') {
    arrow = '-->>';
  } else if (rawArrow === '-x' || rawArrow === '->o') {
    arrow = '-x';
  } else if (rawArrow === '-->x' || rawArrow === '-->o') {
    arrow = '--x';
  } else if (rawArrow === '<-') {
    [from, to] = [to, from];
    arrow = '->>';
  } else if (rawArrow === '<--') {
    [from, to] = [to, from];
    arrow = '-->>';
  }

  if (actMod === '++') arrow += '+';
  else if (actMod === '--') arrow += '-';

  return { from, to, arrow, text };
}

/**
 * PlantUML シーケンス図を Mermaid `sequenceDiagram` へ変換する。
 * Mermaid 未対応文法が 1 件でも含まれる場合は `convertible: false`, `mermaidCode: null` を返す。
 */
export function convertPlantUmlSequenceToMermaid(code: string): PlantUmlSequenceConversion {
  const normalized = code.replace(/\r\n?/g, '\n');
  const rawLines = normalized.split('\n');

  const unsupported: SequenceUnsupportedItem[] = [];
  const bodyLines: string[] = [];
  const participants: string[] = [];
  const participantSet = new Set<string>();
  const blockStack: string[] = [];
  let title: string | null = null;
  let hasContent = false;

  const registerParticipant = (id: string) => {
    if (!id || participantSet.has(id)) return;
    participantSet.add(id);
    participants.push(id);
  };

  let inBlockComment = false;
  let inTitleBlock = false;
  let titleBuf: string[] = [];
  let inNoteBlock: { header: string; lines: string[] } | null = null;
  let skipBraceDepth = 0;

  const DIVIDER_PLACEHOLDER = '__LUCIVO_SEQ_DIVIDER__';

  for (let i = 0; i < rawLines.length; i++) {
    const lineNo = i + 1;
    let line = rawLines[i];

    // ブロックコメント /' ... '/
    if (inBlockComment) {
      const endIdx = line.indexOf("'/");
      if (endIdx < 0) {
        if (line.trim()) bodyLines.push(`  %% ${line.trim()}`);
        continue;
      }
      const before = line.slice(0, endIdx).trim();
      if (before) bodyLines.push(`  %% ${before}`);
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

    if (inTitleBlock) {
      if (/^\s*end\s+title\s*$/i.test(line)) {
        title = titleBuf.join(' ').trim();
        inTitleBlock = false;
        titleBuf = [];
      } else {
        titleBuf.push(line.trim());
      }
      continue;
    }

    if (inNoteBlock) {
      if (/^\s*end\s+note\s*$/i.test(line)) {
        const content = sanitizeMermaidText(inNoteBlock.lines.join('\n'));
        bodyLines.push(`  ${inNoteBlock.header}: ${content}`);
        inNoteBlock = null;
      } else {
        inNoteBlock.lines.push(line.trim());
      }
      continue;
    }

    const trimmed = line.trim();
    if (!trimmed) continue;

    // 未対応ブロック（skinparam ... { ... }）の中身スキップ
    if (skipBraceDepth > 0) {
      for (const ch of trimmed) {
        if (ch === '{') skipBraceDepth++;
        else if (ch === '}') skipBraceDepth--;
      }
      continue;
    }

    // 行コメント
    if (trimmed.startsWith("'")) {
      bodyLines.push(`  %% ${trimmed.slice(1).trim()}`);
      continue;
    }

    // @startuml / @enduml
    if (/^@startuml\b/i.test(trimmed) || /^@enduml\b/i.test(trimmed)) {
      continue;
    }

    // タイトル
    if (/^title$/i.test(trimmed)) {
      inTitleBlock = true;
      titleBuf = [];
      continue;
    }
    const singleTitle = /^title\s+(.+)$/i.exec(trimmed);
    if (singleTitle) {
      title = unquote(singleTitle[1]);
      continue;
    }

    // autonumber
    if (/^autonumber\s*$/i.test(trimmed)) {
      bodyLines.push('  autonumber');
      continue;
    }
    if (/^autonumber\b/i.test(trimmed)) {
      unsupported.push({ line: lineNo, message: `引数付き autonumber は Mermaid 未対応です: ${trimmed}` });
      continue;
    }

    // 遅延 (...)・余白 (|||)
    if (/^\.{3}/.test(trimmed) || /^\|\|\|/.test(trimmed)) {
      unsupported.push({ line: lineNo, message: `遅延・余白記法は Mermaid 未対応です: ${trimmed}` });
      continue;
    }

    // 未対応ディレクティブ
    if (UNSUPPORTED_KEYWORD_RE.test(trimmed)) {
      const kw = trimmed.split(/\s+/)[0];
      unsupported.push({ line: lineNo, message: `Mermaid 未対応文法 "${kw}" が含まれています` });
      if (trimmed.includes('{')) {
        for (const ch of trimmed) {
          if (ch === '{') skipBraceDepth++;
          else if (ch === '}') skipBraceDepth--;
        }
      }
      continue;
    }

    // 色指定付き矢印
    if (COLORED_ARROW_RE.test(trimmed)) {
      unsupported.push({ line: lineNo, message: `色指定付き矢印は Mermaid 未対応です: ${trimmed.slice(0, 48)}` });
      continue;
    }

    // 区切り見出し: == セクション名 == → Note over 先頭,末尾: セクション名
    const dividerMatch = /^==\s*(.+?)\s*==$/.exec(trimmed);
    if (dividerMatch) {
      bodyLines.push(`${DIVIDER_PLACEHOLDER}${sanitizeMermaidText(dividerMatch[1])}`);
      continue;
    }

    // 参加者宣言: participant / actor
    const declMatch = /^(participant|actor)\s+(.+)$/i.exec(trimmed);
    if (declMatch) {
      const kind = declMatch[1].toLowerCase();
      const rest = declMatch[2].trim();
      // ステレオタイプや色指定が付いている場合は未対応として報告
      if (/<<[^>]+>>/.test(rest) || /(?:^|\s)#[0-9A-Za-z_]+(?:\s|$)/.test(rest)) {
        unsupported.push({ line: lineNo, message: `参加者宣言のステレオタイプ／色指定は Mermaid 未対応です: ${trimmed}` });
        continue;
      }
      const asMatch = /^(.+?)\s+as\s+("([^"]+)"|([A-Za-z0-9_.\u3000-\u9FFF-]+))$/i.exec(rest);
      if (asMatch) {
        const label = unquote(asMatch[1]);
        const id = sanitizeParticipantId(asMatch[3] || asMatch[4]);
        registerParticipant(id);
        bodyLines.push(`  ${kind} ${id} as ${label}`);
      } else {
        const id = sanitizeParticipantId(rest);
        registerParticipant(id);
        bodyLines.push(`  ${kind} ${id}`);
      }
      hasContent = true;
      continue;
    }

    // 活性化・非活性化
    const actMatch = /^(activate|deactivate)\s+("([^"]+)"|([A-Za-z0-9_.\u3000-\u9FFF-]+))(?:\s+#[0-9A-Za-z_]+)?$/i.exec(trimmed);
    if (actMatch) {
      const kw = actMatch[1].toLowerCase();
      const id = sanitizeParticipantId(actMatch[3] || actMatch[4]);
      registerParticipant(id);
      bodyLines.push(`  ${kw} ${id}`);
      continue;
    }

    // 制御構造
    const blockStart = /^(alt|opt|loop|par|break|critical)(?:\s+(.*))?$/i.exec(trimmed);
    if (blockStart) {
      const kw = blockStart[1].toLowerCase();
      const cond = (blockStart[2] || '').trim();
      blockStack.push(kw);
      bodyLines.push(cond ? `  ${kw} ${cond}` : `  ${kw}`);
      continue;
    }
    const elseMatch = /^else(?:\s+(.*))?$/i.exec(trimmed);
    if (elseMatch) {
      const cond = (elseMatch[1] || '').trim();
      const parent = blockStack[blockStack.length - 1];
      const mermaidKw = parent === 'par' ? 'and' : 'else';
      bodyLines.push(cond ? `  ${mermaidKw} ${cond}` : `  ${mermaidKw}`);
      continue;
    }
    if (/^end$/i.test(trimmed)) {
      if (blockStack.length === 0) {
        unsupported.push({ line: lineNo, message: '対応する開始ブロックがない end があります' });
      } else {
        blockStack.pop();
        bodyLines.push('  end');
      }
      continue;
    }

    // ノート（単行・複数行）
    const noteSingle = /^note\s+(left\s+of|right\s+of|over)\s+([^:]+?)\s*:\s*(.+)$/i.exec(trimmed);
    if (noteSingle) {
      const pos = noteSingle[1].replace(/\s+/g, ' ').toLowerCase();
      const targets = noteSingle[2].split(',').map(s => sanitizeParticipantId(s)).filter(Boolean).join(',');
      bodyLines.push(`  Note ${pos} ${targets}: ${sanitizeMermaidText(noteSingle[3])}`);
      continue;
    }
    const noteMulti = /^note\s+(left\s+of|right\s+of|over)\s+([^:]+?)\s*$/i.exec(trimmed);
    if (noteMulti) {
      const pos = noteMulti[1].replace(/\s+/g, ' ').toLowerCase();
      const targets = noteMulti[2].split(',').map(s => sanitizeParticipantId(s)).filter(Boolean).join(',');
      inNoteBlock = { header: `Note ${pos} ${targets}`, lines: [] };
      continue;
    }

    // メッセージ矢印
    const msg = parseSequenceMessage(trimmed);
    if (msg) {
      registerParticipant(msg.from);
      registerParticipant(msg.to);
      bodyLines.push(`  ${msg.from}${msg.arrow}${msg.to}: ${msg.text}`);
      hasContent = true;
      continue;
    }

    // 解釈できない行は未対応文法として報告
    unsupported.push({
      line: lineNo,
      message: `Mermaid へ自動変換できない文法です: ${trimmed.slice(0, 48)}`
    });
  }

  if (blockStack.length > 0) {
    unsupported.push({ line: rawLines.length, message: '閉じられていない制御ブロックがあります' });
  }
  if (inNoteBlock) {
    unsupported.push({ line: rawLines.length, message: '閉じられていない note ブロックがあります' });
  }

  if (unsupported.length > 0 || !hasContent) {
    return {
      convertible: false,
      mermaidCode: null,
      unsupported
    };
  }

  // 区切り見出しプレースホルダを Note over へ展開
  const firstId = participants[0] || '';
  const lastId = participants[participants.length - 1] || firstId;
  const spanTarget = firstId && lastId && firstId !== lastId ? `${firstId},${lastId}` : firstId;
  const resolvedBody = bodyLines.map(l => {
    if (!l.startsWith(DIVIDER_PLACEHOLDER)) return l;
    const text = l.slice(DIVIDER_PLACEHOLDER.length);
    return spanTarget ? `  Note over ${spanTarget}: ${text}` : `  %% ${text}`;
  });

  const out: string[] = [];
  if (title) {
    out.push('---', `title: ${JSON.stringify(title)}`, '---');
  }
  out.push('sequenceDiagram', ...resolvedBody);

  return {
    convertible: true,
    mermaidCode: out.join('\n'),
    unsupported: []
  };
}
