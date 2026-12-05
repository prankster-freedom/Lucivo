/* ==========================================================================
   PlantUML ユースケース図の内部モデル型定義（DD-PLANTUML-010〜013）
   ========================================================================== */

export type DiagramDirection = 'LR' | 'TB';

export type NodeKind = 'actor' | 'usecase';

export type ContainerKind = 'rectangle' | 'package' | 'boundary' | 'node' | 'cloud' | 'database';

export type RelationStyle = 'solid' | 'dashed';

export type ArrowHead = 'none' | 'arrow' | 'triangle';

export type DirectionHint = 'left' | 'right' | 'up' | 'down' | null;

export type NotePosition = 'left' | 'right' | 'top' | 'bottom' | 'floating';

export interface ParseWarning {
  line: number;
  message: string;
}

export class PlantUmlSyntaxError extends Error {
  readonly line: number;

  constructor(message: string, line: number) {
    super(message);
    this.name = 'PlantUmlSyntaxError';
    this.line = line;
  }
}

export interface UseCaseElement {
  id: string;
  kind: NodeKind;
  label: string;
  stereotype?: string;
  color?: string;
  containerId: string | null;
  order: number;
}

export interface UseCaseContainer {
  id: string;
  kind: ContainerKind;
  label: string;
  stereotype?: string;
  color?: string;
  parentId: string | null;
  order: number;
}

export interface UseCaseRelation {
  id: string;
  from: string;
  to: string;
  style: RelationStyle;
  startHead: ArrowHead;
  endHead: ArrowHead;
  label?: string;
  directionHint: DirectionHint;
  line: number;
}

export interface UseCaseNote {
  id: string;
  text: string;
  position: NotePosition;
  targetId: string | null;
  order: number;
}

export interface PlantUmlUseCaseModel {
  title?: string;
  direction: DiagramDirection;
  elements: UseCaseElement[];
  containers: UseCaseContainer[];
  relations: UseCaseRelation[];
  notes: UseCaseNote[];
  warnings: ParseWarning[];
}

export interface BoxRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface PositionedElement extends BoxRect {
  element: UseCaseElement;
  lines: string[];
  cx: number;
  cy: number;
}

export interface PositionedContainer extends BoxRect {
  container: UseCaseContainer;
  depth: number;
}

export interface PositionedNote extends BoxRect {
  note: UseCaseNote;
  lines: string[];
  anchorX?: number;
  anchorY?: number;
}

export interface PositionedRelation {
  relation: UseCaseRelation;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  cx: number;
  cy: number;
  c1x?: number;
  c1y?: number;
  c2x?: number;
  c2y?: number;
  labelX: number;
  labelY: number;
  labelLines: string[];
  labelWidth: number;
  labelHeight: number;
  curved: boolean;
}

export interface UseCaseLayout {
  width: number;
  height: number;
  titleY?: number;
  titleLines: string[];
  elements: PositionedElement[];
  containers: PositionedContainer[];
  relations: PositionedRelation[];
  notes: PositionedNote[];
}
