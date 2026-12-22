/* ==========================================================================
   文書モデル層と増分字句解析（#291）
   DOM や画面状態（state / runtime）に依存しない純粋なモジュール。
   入力は Markdown 文字列と lex 関数、出力は安定したブロック列・図一覧・リンク定義。
   ========================================================================== */
import { fnv1aHash } from '../utils/hash';
import { treeTokenFor } from './tree';
import { detectDiagramBlock } from '../diagram/core/registry';
import type { DiagramKind } from '../diagram/core/contracts';
import { isPlantUmlInfoString } from '../diagram/plantuml/detector';
import {
  isPlantUmlSequenceDiagram,
  convertPlantUmlSequenceToMermaid
} from '../diagram/plantuml/sequence-converter';

export type { DiagramKind };

export interface DiagramSpec {
  index: number;
  kind?: DiagramKind;
  code: string;
  contentHash: string;
  initialViewKey?: string;
  layoutPath?: string;
  diagramId?: string;
  plantUmlKind?: 'usecase' | 'package';
  gitGraphMode?: 'mermaid' | 'commands';
  gitGraphMainBranch?: string;
}

export interface DocBlock {
  type: string;
  raw: string;
  startOffset: number;
  endOffset: number;
  startLine: number;
  endLine: number;
  key: string;
  token: any;
  diagram: DiagramSpec | null;
}

export interface DocumentModel {
  body: string;
  bodyStartLine: number;
  blocks: DocBlock[];
  tokens: any[];
  diagrams: DiagramSpec[];
  links: Record<string, any>;
  hasFootnotes: boolean;
  incrementalUsed: boolean;
}

export interface ParseDocumentOptions {
  lex: (src: string) => any;
  prevModel?: DocumentModel | null;
}

export function countNewlines(text: string): number {
  let n = 0;
  for (let i = 0; i < text.length; i++) {
    if (text.charCodeAt(i) === 10) n++;
  }
  return n;
}

// 文書全体に効く構文（参照リンク定義・脚注・生 HTML ブロック）がある場合は保守的に全体解析へ戻す
function hasGlobalContextSyntax(body: string): boolean {
  if (/^\s{0,3}\[\^[^\]]+\]:/m.test(body)) return true;
  if (/\[\^[^\]]+\]/.test(body)) return true;
  if (/^\s{0,3}\[[^\]]+\]:/m.test(body)) return true;
  if (/^\s{0,3}<[a-zA-Z!/]/m.test(body)) return true;
  return false;
}

// 閉じていないコードフェンスがある場合は増分境界が崩れるため全体解析へ戻す
function hasUnclosedFence(text: string): boolean {
  const lines = text.split('\n');
  let openChar = '';
  let openLen = 0;
  for (const line of lines) {
    const m = /^\s{0,3}(`{3,}|~{3,})/.exec(line);
    if (!m) continue;
    const fence = m[1];
    if (!openChar) {
      openChar = fence[0];
      openLen = fence.length;
    } else if (fence[0] === openChar && fence.length >= openLen && /^\s{0,3}(`{3,}|~{3,})\s*$/.test(line)) {
      openChar = '';
      openLen = 0;
    }
  }
  return openChar !== '';
}

function endsWithBlankLine(block: DocBlock): boolean {
  return block.type === 'space' || block.raw.endsWith('\n\n');
}

function buildBlocksFromLexed(
  lexed: any[],
  baseOffset: number,
  baseLine: number,
  startDiagramIndex: number
): { blocks: DocBlock[]; diagrams: DiagramSpec[]; hasFootnotes: boolean } {
  const blocks: DocBlock[] = [];
  const diagrams: DiagramSpec[] = [];
  let hasFootnotes = false;
  let offset = baseOffset;
  let line = baseLine;
  let diagIdx = startDiagramIndex;

  for (const rawToken of lexed) {
    if (rawToken.type === 'footnoteDef') hasFootnotes = true;
    const raw: string = rawToken.raw || '';
    const startOffset = offset;
    const endOffset = offset + raw.length;
    const startLine = line;
    const endLine = line + countNewlines(raw);
    offset = endOffset;
    line = endLine;

    let outToken: any = rawToken;
    let diagram: DiagramSpec | null = null;
    const detected = rawToken.type === 'code' ? detectDiagramBlock(rawToken.lang, rawToken.text || '') : null;
    if (detected) {
      const { kind, code, hashSeed, meta } = detected;
      const contentHash = fnv1aHash(hashSeed);
      if (kind === 'mermaid') {
        diagram = {
          index: diagIdx,
          code,
          contentHash,
          ...(meta.layoutPath ? { layoutPath: meta.layoutPath } : {}),
          ...(meta.diagramId ? { diagramId: meta.diagramId } : {})
        };
        diagrams.push(diagram);
        outToken = {
          type: 'lucivoDiagram',
          raw,
          kind: 'mermaid',
          index: diagIdx,
          code,
          contentHash,
          ...(meta.layoutPath ? { layoutPath: meta.layoutPath } : {}),
          ...(meta.diagramId ? { diagramId: meta.diagramId } : {}),
          __mermaid: {
            index: diagIdx,
            contentHash,
            ...(meta.layoutPath ? { layoutPath: meta.layoutPath } : {}),
            ...(meta.diagramId ? { diagramId: meta.diagramId } : {})
          }
        };
      } else if (kind === 'gitgraph') {
        diagram = {
          index: diagIdx,
          kind: 'gitgraph',
          code,
          contentHash,
          gitGraphMode: meta.gitGraphMode || 'mermaid',
          ...(meta.gitGraphMainBranch ? { gitGraphMainBranch: meta.gitGraphMainBranch } : {})
        };
        diagrams.push(diagram);
        outToken = {
          type: 'lucivoDiagram',
          raw,
          kind: 'gitgraph',
          gitGraphMode: meta.gitGraphMode || 'mermaid',
          ...(meta.gitGraphMainBranch ? { gitGraphMainBranch: meta.gitGraphMainBranch } : {}),
          index: diagIdx,
          code,
          contentHash,
          __gitgraph: {
            index: diagIdx,
            contentHash,
            gitGraphMode: meta.gitGraphMode || 'mermaid',
            ...(meta.gitGraphMainBranch ? { gitGraphMainBranch: meta.gitGraphMainBranch } : {})
          }
        };
      } else if (kind === 'structurizr') {
        diagram = {
          index: diagIdx,
          kind: 'structurizr',
          code,
          contentHash,
          initialViewKey: meta.initialViewKey,
          ...(meta.layoutPath ? { layoutPath: meta.layoutPath } : {})
        };
        diagrams.push(diagram);
        outToken = {
          type: 'lucivoDiagram',
          raw,
          kind: 'structurizr',
          index: diagIdx,
          code,
          contentHash,
          initialViewKey: meta.initialViewKey,
          ...(meta.layoutPath ? { layoutPath: meta.layoutPath } : {}),
          __structurizr: {
            index: diagIdx,
            contentHash,
            initialViewKey: meta.initialViewKey,
            ...(meta.layoutPath ? { layoutPath: meta.layoutPath } : {})
          }
        };
      } else if (kind === 'plantuml') {
        diagram = {
          index: diagIdx,
          kind: 'plantuml',
          code,
          contentHash,
          ...(meta.plantUmlKind ? { plantUmlKind: meta.plantUmlKind } : {}),
          ...(meta.layoutPath ? { layoutPath: meta.layoutPath } : {}),
          ...(meta.diagramId ? { diagramId: meta.diagramId } : {})
        };
        diagrams.push(diagram);
        outToken = {
          type: 'lucivoDiagram',
          raw,
          kind: 'plantuml',
          index: diagIdx,
          code,
          contentHash,
          ...(meta.plantUmlKind ? { plantUmlKind: meta.plantUmlKind } : {}),
          ...(meta.layoutPath ? { layoutPath: meta.layoutPath } : {}),
          ...(meta.diagramId ? { diagramId: meta.diagramId } : {}),
          __plantuml: {
            index: diagIdx,
            contentHash,
            ...(meta.plantUmlKind ? { plantUmlKind: meta.plantUmlKind } : {}),
            ...(meta.layoutPath ? { layoutPath: meta.layoutPath } : {}),
            ...(meta.diagramId ? { diagramId: meta.diagramId } : {})
          }
        };
      }
      diagIdx++;
    } else if (rawToken.type === 'code' && isPlantUmlInfoString(rawToken.lang)) {
      const code = (rawToken.text || '').trim();
      if (isPlantUmlSequenceDiagram(code)) {
        // PlantUML シーケンス図は Mermaid 変換可否を判定してトークンへ付与する（FR-PLANTUML-004, DD-PLANTUML-015）
        const conv = convertPlantUmlSequenceToMermaid(code);
        outToken = {
          ...rawToken,
          plantUmlFallback: true,
          plantUmlSequence: {
            codeHash: fnv1aHash(code),
            convertible: conv.convertible,
            unsupported: conv.unsupported
          }
        };
      } else {
        // ユースケース図・シーケンス図以外の PlantUML は通常コードブロックへ安全フォールバック（FR-PLANTUML-002, ARC-PLANTUML-001）
        outToken = { ...rawToken, plantUmlFallback: true };
      }
    } else {
      const treeTok = treeTokenFor(rawToken);
      if (treeTok) {
        (treeTok as any).__isTree = true;
        outToken = treeTok;
      } else {
        if (rawToken.type === 'heading') {
          rawToken.srcLine = startLine;
        }
        outToken = rawToken;
      }
    }

    const key = diagram
      ? (diagram.kind === 'structurizr'
        ? `s:${diagram.contentHash}`
        : diagram.kind === 'plantuml'
          ? `p:${diagram.contentHash}`
          : `m:${diagram.contentHash}`)
      : `${outToken.type}:${fnv1aHash(raw)}`;
    blocks.push({
      type: outToken.type,
      raw,
      startOffset,
      endOffset,
      startLine,
      endLine,
      key,
      token: outToken,
      diagram
    });
  }
  return { blocks, diagrams, hasFootnotes };
}

function shiftBlock(
  block: DocBlock,
  offsetDelta: number,
  lineDelta: number,
  nextDiagIdx: number
): { block: DocBlock; diagram: DiagramSpec | null; nextDiagIdx: number } {
  let token = block.token;
  let diagram = block.diagram;
  if (diagram) {
    const idx = nextDiagIdx++;
    if (diagram.kind === 'structurizr') {
      diagram = {
        index: idx,
        kind: 'structurizr',
        code: diagram.code,
        contentHash: diagram.contentHash,
        initialViewKey: diagram.initialViewKey,
        ...(diagram.layoutPath ? { layoutPath: diagram.layoutPath } : {})
      };
      token = {
        ...token,
        index: idx,
        __structurizr: {
          index: idx,
          contentHash: diagram.contentHash,
          initialViewKey: diagram.initialViewKey,
          ...(diagram.layoutPath ? { layoutPath: diagram.layoutPath } : {})
        }
      };
    } else if (diagram.kind === 'plantuml') {
      diagram = {
        index: idx,
        kind: 'plantuml',
        code: diagram.code,
        contentHash: diagram.contentHash,
        ...(diagram.plantUmlKind ? { plantUmlKind: diagram.plantUmlKind } : {}),
        ...(diagram.layoutPath ? { layoutPath: diagram.layoutPath } : {}),
        ...(diagram.diagramId ? { diagramId: diagram.diagramId } : {})
      };
      token = {
        ...token,
        index: idx,
        __plantuml: {
          index: idx,
          contentHash: diagram.contentHash,
          ...(diagram.plantUmlKind ? { plantUmlKind: diagram.plantUmlKind } : {}),
          ...(diagram.layoutPath ? { layoutPath: diagram.layoutPath } : {}),
          ...(diagram.diagramId ? { diagramId: diagram.diagramId } : {})
        }
      };
    } else if (diagram.kind === 'gitgraph') {
      diagram = {
        index: idx,
        kind: 'gitgraph',
        code: diagram.code,
        contentHash: diagram.contentHash,
        gitGraphMode: diagram.gitGraphMode,
        gitGraphMainBranch: diagram.gitGraphMainBranch
      };
      token = {
        ...token,
        index: idx,
        gitGraphMode: diagram.gitGraphMode,
        gitGraphMainBranch: diagram.gitGraphMainBranch,
        __gitgraph: {
          index: idx,
          contentHash: diagram.contentHash,
          gitGraphMode: diagram.gitGraphMode,
          gitGraphMainBranch: diagram.gitGraphMainBranch
        }
      };
    } else {
      diagram = {
        index: idx,
        code: diagram.code,
        contentHash: diagram.contentHash,
        ...(diagram.layoutPath ? { layoutPath: diagram.layoutPath } : {}),
        ...(diagram.diagramId ? { diagramId: diagram.diagramId } : {})
      };
      token = {
        ...token,
        index: idx,
        ...(diagram.layoutPath ? { layoutPath: diagram.layoutPath } : {}),
        ...(diagram.diagramId ? { diagramId: diagram.diagramId } : {}),
        __mermaid: {
          index: idx,
          contentHash: diagram.contentHash,
          ...(diagram.layoutPath ? { layoutPath: diagram.layoutPath } : {}),
          ...(diagram.diagramId ? { diagramId: diagram.diagramId } : {})
        }
      };
    }
  } else if (token.type === 'heading') {
    token = { ...token, srcLine: block.startLine + lineDelta };
  }
  return {
    block: {
      ...block,
      startOffset: block.startOffset + offsetDelta,
      endOffset: block.endOffset + offsetDelta,
      startLine: block.startLine + lineDelta,
      endLine: block.endLine + lineDelta,
      token,
      diagram
    },
    diagram,
    nextDiagIdx
  };
}

function tryIncrementalParse(
  body: string,
  bodyStartLine: number,
  prev: DocumentModel,
  lex: (src: string) => any
): DocumentModel | null {
  if (prev.blocks.length < 4 || prev.hasFootnotes) return null;
  if (hasGlobalContextSyntax(prev.body) || hasGlobalContextSyntax(body)) return null;
  if (hasUnclosedFence(prev.body) || hasUnclosedFence(body)) return null;

  const prevBody = prev.body;
  const minLen = Math.min(prevBody.length, body.length);
  let commonPrefix = 0;
  while (commonPrefix < minLen && prevBody.charCodeAt(commonPrefix) === body.charCodeAt(commonPrefix)) {
    commonPrefix++;
  }
  let commonSuffix = 0;
  const maxSuffix = minLen - commonPrefix;
  while (
    commonSuffix < maxSuffix
    && prevBody.charCodeAt(prevBody.length - 1 - commonSuffix) === body.charCodeAt(body.length - 1 - commonSuffix)
  ) {
    commonSuffix++;
  }

  const prevBlocks = prev.blocks;
  // 変更箇所の手前にある完全一致ブロックのうち、空行境界かつ 1 ブロックの安全マージンを残す
  let prefixCount = 0;
  while (prefixCount < prevBlocks.length && prevBlocks[prefixCount].endOffset <= commonPrefix) {
    prefixCount++;
  }
  prefixCount = Math.max(0, prefixCount - 1);
  while (prefixCount > 0 && !endsWithBlankLine(prevBlocks[prefixCount - 1])) {
    prefixCount--;
  }

  // 変更箇所の後ろにある完全一致ブロックのうち、直前が空行境界かつ 1 ブロックの安全マージンを残す
  const prevSuffixThreshold = prevBody.length - commonSuffix;
  let suffixStart = prevBlocks.length;
  while (suffixStart > prefixCount && prevBlocks[suffixStart - 1].startOffset >= prevSuffixThreshold) {
    suffixStart--;
  }
  suffixStart = Math.min(prevBlocks.length, suffixStart + 1);
  while (suffixStart < prevBlocks.length && suffixStart > 0 && !endsWithBlankLine(prevBlocks[suffixStart - 1])) {
    suffixStart++;
  }

  const suffixCount = prevBlocks.length - suffixStart;
  if (prefixCount + suffixCount < 2) return null;

  const prefixEndOffset = prefixCount > 0 ? prevBlocks[prefixCount - 1].endOffset : 0;
  const prefixEndLine = prefixCount > 0 ? prevBlocks[prefixCount - 1].endLine : bodyStartLine;
  const prevSuffixStartOffset = suffixStart < prevBlocks.length ? prevBlocks[suffixStart].startOffset : prevBody.length;
  const offsetDelta = body.length - prevBody.length;
  const nextSuffixStartOffset = prevSuffixStartOffset + offsetDelta;
  if (nextSuffixStartOffset < prefixEndOffset) return null;

  const midSrc = body.slice(prefixEndOffset, nextSuffixStartOffset);
  if (hasUnclosedFence(midSrc)) return null;
  if (suffixCount > 0 && midSrc.length > 0 && !midSrc.endsWith('\n\n')) {
    return null;
  }

  const midLexed = midSrc.length > 0 ? lex(midSrc) : [];
  if (midLexed.links && Object.keys(midLexed.links).length > 0) return null;

  const lineDelta = countNewlines(body) - countNewlines(prevBody);
  const blocks: DocBlock[] = [];
  const diagrams: DiagramSpec[] = [];
  let diagIdx = 0;

  for (let i = 0; i < prefixCount; i++) {
    const b = prevBlocks[i];
    if (prev.bodyStartLine === bodyStartLine) {
      blocks.push(b);
      if (b.diagram) {
        diagrams.push(b.diagram);
        diagIdx++;
      }
    } else {
      const shifted = shiftBlock(b, 0, bodyStartLine - prev.bodyStartLine, diagIdx);
      blocks.push(shifted.block);
      if (shifted.diagram) diagrams.push(shifted.diagram);
      diagIdx = shifted.nextDiagIdx;
    }
  }

  const midBuilt = buildBlocksFromLexed(midLexed, prefixEndOffset, prefixEndLine, diagIdx);
  if (midBuilt.hasFootnotes) return null;
  blocks.push(...midBuilt.blocks);
  diagrams.push(...midBuilt.diagrams);
  diagIdx += midBuilt.diagrams.length;

  const suffixLineDelta = (bodyStartLine - prev.bodyStartLine) + lineDelta;
  for (let i = suffixStart; i < prevBlocks.length; i++) {
    const shifted = shiftBlock(prevBlocks[i], offsetDelta, suffixLineDelta, diagIdx);
    blocks.push(shifted.block);
    if (shifted.diagram) diagrams.push(shifted.diagram);
    diagIdx = shifted.nextDiagIdx;
  }

  return {
    body,
    bodyStartLine,
    blocks,
    tokens: blocks.map(b => b.token),
    diagrams,
    links: prev.links,
    hasFootnotes: false,
    incrementalUsed: true
  };
}

export function parseDocumentModel(
  rawMarkdown: string,
  body: string,
  options: ParseDocumentOptions
): DocumentModel {
  const bodyStartLine = countNewlines(rawMarkdown.slice(0, rawMarkdown.length - body.length));
  const prev = options.prevModel || null;

  // 脚注を含む文書は resetFootnotes() 後に lexer の副作用で定義を再登録する必要があるためキャッシュ再利用しない
  if (prev && !prev.hasFootnotes && !hasGlobalContextSyntax(body) && prev.body === body && prev.bodyStartLine === bodyStartLine) {
    return { ...prev, incrementalUsed: true };
  }

  if (prev) {
    const inc = tryIncrementalParse(body, bodyStartLine, prev, options.lex);
    if (inc) return inc;
  }

  const lexed: any = options.lex(body);
  const built = buildBlocksFromLexed(lexed, 0, bodyStartLine, 0);
  return {
    body,
    bodyStartLine,
    blocks: built.blocks,
    tokens: built.blocks.map(b => b.token),
    diagrams: built.diagrams,
    links: lexed.links || {},
    hasFootnotes: built.hasFootnotes,
    incrementalUsed: false
  };
}
