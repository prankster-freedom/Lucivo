// @ts-nocheck
// 文書モデル解析・フロントマター分離・図スロットハッシュ付与（DD-MARKDOWN-080, FR-MARKDOWN-008, #291）
import { DEFAULT_GIT_GRAPH_OPTIONS } from '../diagram/gitgraph';
import { getBlockCurve } from '../diagram/mermaid-config';
import { splitFrontMatter, buildFrontMatterHtml } from '../markdown/front-matter';
import { noteRawHtmlBlocks } from '../markdown/block-renderers';
import { resetFootnotes, applyFootnotes } from '../markdown/footnotes';
import { parseDocumentModel } from '../markdown/document-model';
import { state, runtime } from './state';
import {
  buildGitGraphSlotHash,
  buildMermaidSlotHash,
  buildPlantUmlSlotHash,
  buildStructurizrSlotHash,
  type DiagramVisualEnv
} from './render-pipeline-plan';

export interface ParsedDocumentForRender {
  yaml: string | null;
  frontMatterHtml: string;
  mermaidBlocks: any[];
  tokensToKeep: any[];
  links: Record<string, any>;
  hasFootnotes: boolean;
}

export function parseDocumentForRender(rawMarkdown: string): ParsedDocumentForRender {
  // フロントマターは Marked に渡さない。渡すと先頭の --- が水平線、YAML が段落になる（DD-MARKDOWN-080）
  const { yaml, body } = splitFrontMatter(rawMarkdown);
  noteRawHtmlBlocks(body);
  resetFootnotes();
  const model = parseDocumentModel(rawMarkdown, body, {
    lex: src => marked.lexer(src),
    prevModel: runtime.prevDocModel
  });
  runtime.prevDocModel = model;

  const visualEnv: DiagramVisualEnv = {
    appearance: state.appearance,
    palette: state.palette,
    tone: state.tone,
    infographicStyle: state.infographicStyle,
    isVisualMode: state.isVisualMode
  };

  const mermaidBlocks: any[] = [];
  runtime.lastMermaidSources = [];
  const webStructurizr = typeof __LUCIVO_STRUCTURIZR__ !== 'undefined' ? __LUCIVO_STRUCTURIZR__ : false;
  const tokensToKeep: any[] = model.tokens.map(token => {
    if (token.type === 'lucivoDiagram' && token.__mermaid) {
      const idx = token.index;
      const code = token.code;
      const curve = getBlockCurve(idx, code);
      const layoutPath = token.layoutPath;
      const diagramId = token.diagramId;
      const folderCtx = layoutPath && runtime.openedFolder ? `${runtime.openedFolder.name}:${runtime.currentFolderPath || ''}` : '';
      const hash = buildMermaidSlotHash(code, layoutPath, diagramId, folderCtx, curve, visualEnv);
      mermaidBlocks[idx] = { index: idx, kind: 'mermaid', code, hash, curve, layoutPath, diagramId };
      runtime.lastMermaidSources[idx] = code;
      return {
        ...token,
        curve,
        __mermaid: { index: idx, hash, curve, layoutPath, diagramId }
      };
    }
    if (token.type === 'lucivoDiagram' && token.__structurizr && webStructurizr) {
      const idx = token.index;
      const code = token.code;
      const initialViewKey = token.initialViewKey;
      const layoutPath = token.layoutPath;
      const folderCtx = runtime.openedFolder ? `${runtime.openedFolder.name}:${runtime.currentFolderPath || ''}` : '';
      const hash = buildStructurizrSlotHash(code, initialViewKey, layoutPath, folderCtx, visualEnv);
      mermaidBlocks[idx] = { index: idx, kind: 'structurizr', code, hash, initialViewKey, layoutPath };
      return {
        ...token,
        __structurizr: { index: idx, hash, contentHash: token.contentHash, initialViewKey, layoutPath, folderCtx }
      };
    }
    if (token.type === 'lucivoDiagram' && token.__plantuml) {
      const idx = token.index;
      const code = token.code;
      const plantUmlKind = token.plantUmlKind || token.__plantuml.plantUmlKind;
      const layoutPath = token.layoutPath || token.__plantuml.layoutPath;
      const diagramId = token.diagramId || token.__plantuml.diagramId;
      const hash = buildPlantUmlSlotHash(plantUmlKind, code, layoutPath, diagramId, visualEnv);
      mermaidBlocks[idx] = {
        index: idx,
        kind: 'plantuml',
        code,
        hash,
        ...(plantUmlKind ? { plantUmlKind } : {}),
        ...(layoutPath ? { layoutPath } : {}),
        ...(diagramId ? { diagramId } : {})
      };
      return {
        ...token,
        __plantuml: {
          index: idx,
          hash,
          contentHash: token.contentHash,
          ...(plantUmlKind ? { plantUmlKind } : {}),
          ...(layoutPath ? { layoutPath } : {}),
          ...(diagramId ? { diagramId } : {})
        }
      };
    }
    if (token.type === 'lucivoDiagram' && token.__gitgraph) {
      const idx = token.index;
      const code = token.code;
      const gitGraphMode = token.gitGraphMode || token.__gitgraph.gitGraphMode || 'mermaid';
      const gitGraphMainBranch = token.gitGraphMainBranch || token.__gitgraph.gitGraphMainBranch;
      const gitGraphOpts = state.gitGraphOptsByIndex.get(idx) || DEFAULT_GIT_GRAPH_OPTIONS;
      const showOrphans = gitGraphOpts.showOrphans !== false;
      const optsSig = `${gitGraphOpts.showHead ? '1' : '0'}${gitGraphOpts.showCommitId ? '1' : '0'}${showOrphans ? '1' : '0'}`;
      const hash = buildGitGraphSlotHash(gitGraphMode, gitGraphMainBranch, code, optsSig, visualEnv);
      mermaidBlocks[idx] = {
        index: idx,
        kind: 'gitgraph',
        gitGraphMode,
        gitGraphMainBranch,
        code,
        hash,
        gitGraphOpts
      };
      runtime.lastMermaidSources[idx] = code;
      return {
        ...token,
        gitGraphMode,
        gitGraphMainBranch,
        gitGraphOpts,
        __gitgraph: { index: idx, hash, optsSig, gitGraphMode }
      };
    }
    return token;
  });

  const frontMatterHtml = yaml !== null && state.showFrontMatter ? buildFrontMatterHtml(yaml) : '';

  // 脚注の番号と一覧を決める。Visualモードは章ごと、高速モードは文書の末尾に置く（FR-MARKDOWN-008）
  return {
    yaml,
    frontMatterHtml,
    mermaidBlocks,
    tokensToKeep: applyFootnotes(tokensToKeep, state.isVisualMode),
    links: model.links,
    hasFootnotes: model.hasFootnotes
  };
}
