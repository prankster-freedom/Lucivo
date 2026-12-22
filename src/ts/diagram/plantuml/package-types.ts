/* ==========================================================================
   PlantUML パッケージ図の内部モデル・レイアウト型定義（DD-PLANTUML-020〜022）
   ========================================================================== */
import type {
  BoxRect,
  DiagramDirection,
  DirectionHint,
  NotePosition,
  ParseWarning,
  RelationStyle
} from './types';

export type PackageContainerKind =
  | 'package'
  | 'namespace'
  | 'folder'
  | 'frame'
  | 'node'
  | 'cloud'
  | 'database'
  | 'rectangle';

export type PackageElementKind =
  | 'class'
  | 'interface'
  | 'abstract'
  | 'enum'
  | 'component'
  | 'artifact'
  | 'file'
  | 'entity'
  | 'object'
  | 'node'
  | 'database'
  | 'rectangle'
  | 'card'
  | 'collections'
  | 'generic';

export type PackageArrowHead =
  | 'none'
  | 'arrow'
  | 'triangle'
  | 'diamond'
  | 'hollow-diamond';

export interface PackageContainer {
  id: string;
  kind: PackageContainerKind;
  label: string;
  stereotype?: string;
  color?: string;
  parentId: string | null;
  order: number;
}

export interface PackageElement {
  id: string;
  kind: PackageElementKind;
  label: string;
  stereotype?: string;
  color?: string;
  containerId: string | null;
  order: number;
}

export interface PackageRelation {
  id: string;
  from: string;
  to: string;
  style: RelationStyle;
  startHead: PackageArrowHead;
  endHead: PackageArrowHead;
  label?: string;
  directionHint: DirectionHint;
  line: number;
}

export interface PackageNote {
  id: string;
  text: string;
  position: NotePosition;
  targetId: string | null;
  order: number;
}

export interface PlantUmlPackageModel {
  title?: string;
  direction: DiagramDirection;
  containers: PackageContainer[];
  elements: PackageElement[];
  relations: PackageRelation[];
  notes: PackageNote[];
  warnings: ParseWarning[];
}

export interface PositionedPackageContainer extends BoxRect {
  container: PackageContainer;
  depth: number;
  tabWidth: number;
  tabHeight: number;
  isEmpty: boolean;
}

export interface PositionedPackageElement extends BoxRect {
  element: PackageElement;
  lines: string[];
  cx: number;
  cy: number;
}

export interface PositionedPackageNote extends BoxRect {
  note: PackageNote;
  lines: string[];
  anchorX?: number;
  anchorY?: number;
}

export interface PositionedPackageRelation {
  relation: PackageRelation;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  cx: number;
  cy: number;
  labelX: number;
  labelY: number;
  labelLines: string[];
  labelWidth: number;
  labelHeight: number;
  curved: boolean;
}

export interface PackageLayout {
  width: number;
  height: number;
  titleY?: number;
  titleLines: string[];
  containers: PositionedPackageContainer[];
  elements: PositionedPackageElement[];
  relations: PositionedPackageRelation[];
  notes: PositionedPackageNote[];
}
