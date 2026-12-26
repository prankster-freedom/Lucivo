// PDF to Markdown 変換パイプライン 共通中間表現（IR v1.0）および Port / Adapter 型定義（DD-PDF2MD-010）

/** 上端左原点の PDF ポイント座標 [x0, y0, x1, y1]（x0 < x1, y0 < y1） */
export type BBox = [number, number, number, number];

export type ImageFormat = 'webp' | 'jxl' | 'svg';
export type RasterImageFormat = 'webp' | 'jxl';
export type OcrStatus = 'pending' | 'optional';

export type FallbackReason =
  | 'garbled_text'
  | 'scanned_image'
  | 'formula_or_symbol'
  | 'complex_table'
  | 'complex_layout'
  | 'raster_figure'
  | 'vector_figure';

export type SemanticType = 'heading' | 'paragraph' | 'list_item' | 'toc_item';

export interface RgbaBitmap {
  width: number;
  height: number;
  /** RGBA 8bit ピクセル配列（長さ = width * height * 4） */
  data: Uint8ClampedArray;
}

export interface VectorPathCommand {
  op: 'M' | 'L' | 'C' | 'Z';
  coords: number[];
}

export interface VectorPathSpec {
  bbox: BBox;
  commands: VectorPathCommand[];
  strokeColor?: string | null;
  fillColor?: string | null;
  lineWidth?: number;
}

export interface RawTextLine {
  text: string;
  bbox: BBox;
  fontSize: number;
  fontName: string;
  hasToUnicode: boolean;
  /** 同一行内で大きく離れた列ギャップの数（表検知用） */
  columnGaps?: number;
}

export interface RawVisualRegion {
  kind: 'raster' | 'vector';
  bbox: BBox;
  rasterImage?: RgbaBitmap;
  vectorPaths?: VectorPathSpec[];
}

export interface RawPageData {
  page: number;
  pageSize: { width: number; height: number };
  textLines: RawTextLine[];
  visualRegions: RawVisualRegion[];
  /** ページ上に非自明な描画命令（テキスト・画像・塗り/線パス・シェーディング等）が存在するか */
  hasVisualContent?: boolean;
}

export interface ParserBlockMeta {
  type: 'text' | 'image' | 'vector' | 'mixed';
  font_size?: number;
  font_name?: string;
  has_tounicode: boolean;
  garbled_ratio: number;
  math_symbol_ratio?: number;
  column_gaps?: number;
  line_count?: number;
}

export interface TextBlockEvaluation {
  extraction_mode: 'text';
  semantic_type: SemanticType;
  heading_level?: 1 | 2 | 3 | 4 | 5 | 6;
  list_ordered?: boolean;
  /** 番号付きリストの元の開始番号（未指定時は 1 始まりの連番） */
  list_start?: number;
  /** リスト・目次項目のネスト階層（0 始まり） */
  indent_level?: number;
  /** 目次項目の最上位レベル（CHAPTER 等）強調フラグ */
  toc_emphasis?: boolean;
}

export interface ImageBlockEvaluation {
  extraction_mode: 'image';
  ocr_status: OcrStatus;
  reason: FallbackReason;
  preferred_format: ImageFormat;
}

export type BlockEvaluation = TextBlockEvaluation | ImageBlockEvaluation;

export interface AssetInfo {
  path: string;
  format: ImageFormat;
  width: number;
  height: number;
}

export interface IrBlock {
  id: string;
  bbox: BBox;
  reading_order: number;
  parser_meta: ParserBlockMeta;
  evaluation: BlockEvaluation;
  content?: string;
  asset?: AssetInfo;
}

export interface PageIr {
  schema_version: '1.0';
  source_name: string;
  page: number;
  page_size: { width: number; height: number };
  blocks: IrBlock[];
}

export interface IPdfDocumentSession {
  readonly pageCount: number;
  parsePage(pageNumber: number): Promise<RawPageData>;
  renderRegion(pageNumber: number, bbox: BBox, dpi: number, rawPage?: RawPageData): Promise<RgbaBitmap>;
  /** 同一ページ内の複数領域を 1 回の page.render() から切り出す一括レンダリング（未実装時は renderRegion を逐次呼び出し） */
  renderRegions?(pageNumber: number, bboxes: BBox[], dpi: number, rawPage?: RawPageData): Promise<RgbaBitmap[]>;
  extractSvg(pageNumber: number, bbox: BBox, rawPage: RawPageData): string | null;
  /** ページ処理完了後に内部キャッシュを解放する */
  cleanupPage?(pageNumber: number): void;
  close(): Promise<void>;
}

export interface IPdfParser {
  open(pdfData: Uint8Array): Promise<IPdfDocumentSession>;
}

export interface EncodeOptions {
  lossless?: boolean;
  quality?: number;
  /** JPEG XL エンコードの探索強度（1〜9、小さいほど高速） */
  effort?: number;
  /** WebP エンコードの圧縮メソッド（0〜6、小さいほど高速） */
  method?: number;
}

export interface IImageEncoder {
  /** 推奨並列エンコード数（未指定時は 1） */
  readonly concurrency?: number;
  /** WASM モジュール等を事前にロード・初期化する */
  warmup?(format: RasterImageFormat): Promise<void>;
  encode(bitmap: RgbaBitmap, format: RasterImageFormat, options?: EncodeOptions): Promise<Uint8Array>;
  /** 保持している Worker プール等のリソースを解放する */
  dispose?(): void;
}

export interface ConvertProgress {
  phase: 'opening' | 'parsing' | 'encoding' | 'building' | 'done';
  currentPage: number;
  totalPages: number;
}

export type PageNumberingMode = 'physical' | 'label';

export interface PdfPageLabelsInfo {
  totalPages: number;
  /** 1 始まり物理ページ順の /PageLabels 配列（未定義または物理番号と完全一致なら null） */
  pageLabels: string[] | null;
  /** 物理ページ番号（1..N）と異なる /PageLabels を持つか */
  hasDistinctPageLabels: boolean;
}

export interface ConvertOptions {
  sourceName?: string;
  baseName?: string;
  defaultImageFormat?: RasterImageFormat;
  enableSvgExtraction?: boolean;
  renderDpi?: number;
  includeMetadata?: boolean;
  pageRange?: { start?: number; end?: number };
  /** 変換対象の 1 始まりページ番号配列（重複排除・昇順ソートして処理。未指定なら pageRange または全ページ） */
  pages?: number[];
  signal?: AbortSignal;
  onProgress?: (progress: ConvertProgress) => void;
  /**
   * 画像アセット（.svg / .jxl / .webp）が確定するたびに呼ばれるストリーミング出力フック。
   * 指定された場合は戻り値 result.files にアセット本体を保持せず、完了直後にメモリを解放する。
   */
  onAssetReady?: (file: VirtualFile) => void | Promise<void>;
}

export interface VirtualFile {
  path: string;
  data: Uint8Array | string;
  mimeType: string;
}

export interface OcrTargetEntry {
  id: string;
  page: number;
  path: string;
  format: ImageFormat;
  ocr_status: OcrStatus;
  reason: FallbackReason;
  bbox: BBox;
}

export interface ConvertSummaryMetadata {
  schema_version: '1.0';
  source_name: string;
  markdown_file: string;
  total_pages: number;
  default_image_format: RasterImageFormat;
  summary: {
    text_blocks: number;
    image_blocks: number;
    ocr_pending_blocks: number;
    ocr_optional_blocks: number;
  };
  ocr_targets: OcrTargetEntry[];
  pages: PageIr[];
}

export interface ConvertResult {
  markdownPath: string;
  markdown: string;
  metadata: ConvertSummaryMetadata;
  files: VirtualFile[];
}
