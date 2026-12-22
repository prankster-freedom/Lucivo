/* ==========================================================================
   図表構文認識レジストリ（ARC-MERMAID-007, DD-MERMAID-100）
   ・新規図表の追加を detector 登録で完結させる（Open-Closed 化）
   ・外部ライブラリ非依存で document-model.ts から安全に参照可能
   ========================================================================== */
import type { DetectedDiagram, DiagramDetector } from './contracts';
import { parseMermaidInfoString } from './info-string';
import { parseStructurizrInfoString } from '../structurizr/info-string';
import { detectPlantUmlDiagramKind, parsePlantUmlInfoString } from '../plantuml/detector';
import { isMermaidGitGraph } from '../gitgraph/mermaid-parser';
import { parseGitCommandInfoString } from '../gitgraph/info-string';

const builtinDetectors: DiagramDetector[] = [
  {
    id: 'mermaid',
    detect(rawLang, rawCode) {
      const info = parseMermaidInfoString(rawLang);
      if (!info) return null;
      const code = rawCode.trim();
      if (isMermaidGitGraph(code)) {
        return {
          kind: 'gitgraph',
          code,
          hashSeed: code,
          meta: { gitGraphMode: 'mermaid' }
        };
      }
      const hashSeed = (info.layoutPath || info.diagramId)
        ? `${code}\0${info.layoutPath || ''}\0${info.diagramId || ''}`
        : code;
      return {
        kind: 'mermaid',
        code,
        hashSeed,
        meta: {
          ...(info.layoutPath ? { layoutPath: info.layoutPath } : {}),
          ...(info.diagramId ? { diagramId: info.diagramId } : {})
        }
      };
    }
  },
  {
    id: 'gitgraph-commands',
    detect(rawLang, rawCode) {
      const info = parseGitCommandInfoString(rawLang);
      if (!info) return null;
      const code = rawCode.trim();
      return {
        kind: 'gitgraph',
        code,
        hashSeed: `gitcmd\0${info.mainBranchName || ''}\0${code}`,
        meta: {
          gitGraphMode: 'commands',
          ...(info.mainBranchName ? { gitGraphMainBranch: info.mainBranchName } : {})
        }
      };
    }
  },
  {
    id: 'structurizr',
    detect(rawLang, rawCode) {
      const info = parseStructurizrInfoString(rawLang);
      if (!info) return null;
      const code = rawCode.trim();
      const hashSeed = info.layoutPath
        ? `${code}\0${info.initialViewKey || ''}\0${info.layoutPath}`
        : `${code}\0${info.initialViewKey || ''}`;
      return {
        kind: 'structurizr',
        code,
        hashSeed,
        meta: {
          ...(info.initialViewKey ? { initialViewKey: info.initialViewKey } : {}),
          ...(info.layoutPath ? { layoutPath: info.layoutPath } : {})
        }
      };
    }
  },
  {
    id: 'plantuml',
    detect(rawLang, rawCode) {
      const info = parsePlantUmlInfoString(rawLang);
      if (!info) return null;
      const code = rawCode.trim();
      const plantUmlKind = detectPlantUmlDiagramKind(code);
      if (!plantUmlKind) return null;
      const hashSeed = (info.layoutPath || info.diagramId)
        ? `${plantUmlKind}\0${code}\0${info.layoutPath || ''}\0${info.diagramId || ''}`
        : `${plantUmlKind}\0${code}`;
      return {
        kind: 'plantuml',
        code,
        hashSeed,
        meta: {
          plantUmlKind,
          ...(info.layoutPath ? { layoutPath: info.layoutPath } : {}),
          ...(info.diagramId ? { diagramId: info.diagramId } : {})
        }
      };
    }
  }
];

const customDetectors: DiagramDetector[] = [];

/**
 * 拡張図表の構文認識器を登録する（新規図表追加時の拡張点）。
 */
export function registerDiagramDetector(detector: DiagramDetector): void {
  const idx = customDetectors.findIndex(d => d.id === detector.id);
  if (idx >= 0) customDetectors[idx] = detector;
  else customDetectors.push(detector);
}

/**
 * 登録済み認識器を順に評価し、該当する図表メタ情報を返す。
 */
export function detectDiagramBlock(rawLang: string | undefined | null, rawCode: string): DetectedDiagram | null {
  for (const detector of customDetectors) {
    const res = detector.detect(rawLang, rawCode);
    if (res) return res;
  }
  for (const detector of builtinDetectors) {
    const res = detector.detect(rawLang, rawCode);
    if (res) return res;
  }
  return null;
}
