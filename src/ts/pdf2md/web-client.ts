// Web 版 PDF to Markdown クライアント（js/pdf2md.js → window.LucivoPdf2Md、DD-PDF2MD-070）

import { assetUrl } from '../ui/asset-url';
import { sanitizeBaseName } from './orchestrator';
import {
  formatPhysicalPageSummary,
  parsePageRangeInput,
  parsePageRangeInputByLabels,
} from './page-range';
import type {
  ConvertProgress,
  ConvertResult,
  PdfPageLabelsInfo,
  RasterImageFormat,
  VirtualFile,
} from './types';
import type { WorkerOutboundMessage } from './web-worker';
import { buildZipArchive } from './zip-writer';

export interface Pdf2MdHostCallbacks {
  t: (key: string, params?: Record<string, string | number>) => string;
  showToast: (message: string, durationMs?: number) => void;
  setModalOpen: (id: string, open: boolean) => void;
  setOpenedFolder: (folder: any, pushHistory?: boolean, options?: { skipRender?: boolean }) => void;
  applyLoadedMarkdown: (
    text: string,
    fileName: string,
    folderPath: string | null,
    isSample?: boolean,
    encoding?: string,
    formatted?: any
  ) => void;
  getCurrentMarkdown: () => string;
  downloadBlob: (content: BlobPart, fileName: string, mimeType: string) => void;
}

export interface Pdf2MdVirtualFolder {
  name: string;
  files: Array<{ path: string; name: string; dir: string }>;
  truncated: boolean;
  hasLiveHandle: boolean;
  isRemote: boolean;
  isPdf2MdVirtual: true;
  pdf2mdBaseName: string;
  pdf2mdMarkdownPath: string;
  getFile: (relPath: string) => Promise<File | null>;
  exportZipBytes: (latestMarkdown: string) => Uint8Array;
}

function normalizeLookupPath(relPath: string): string {
  return relPath.replace(/^\.?\//, '').replace(/\\/g, '/');
}

export function createVirtualOpenedFolder(
  baseName: string,
  result: ConvertResult
): Pdf2MdVirtualFolder {
  const fileMap = new Map<string, File>();
  const rawFiles: VirtualFile[] = result.files.map(f => ({
    path: normalizeLookupPath(f.path),
    data: f.data,
    mimeType: f.mimeType,
  }));

  for (const vf of rawFiles) {
    const name = vf.path.split('/').pop() || vf.path;
    const part: BlobPart =
      typeof vf.data === 'string'
        ? vf.data
        : (vf.data.buffer.slice(
            vf.data.byteOffset,
            vf.data.byteOffset + vf.data.byteLength
          ) as ArrayBuffer);
    fileMap.set(vf.path, new File([part], name, { type: vf.mimeType }));
  }

  const mdPath = normalizeLookupPath(result.markdownPath);

  return {
    name: `${baseName} (PDF)`,
    files: [{ path: mdPath, name: mdPath, dir: '' }],
    truncated: false,
    hasLiveHandle: false,
    isRemote: false,
    isPdf2MdVirtual: true,
    pdf2mdBaseName: baseName,
    pdf2mdMarkdownPath: mdPath,
    getFile: async (relPath: string) => {
      const key = normalizeLookupPath(relPath);
      return fileMap.get(key) ?? null;
    },
    exportZipBytes: (latestMarkdown: string) => {
      const updatedFiles: VirtualFile[] = rawFiles.map(vf =>
        vf.path === mdPath
          ? { path: vf.path, data: latestMarkdown, mimeType: 'text/markdown' }
          : vf
      );
      return buildZipArchive(updatedFiles);
    },
  };
}

let activeWorker: Worker | null = null;
let activeRequestId = 0;
let activeCancelReject: (() => void) | null = null;

function ensureWorker(): Worker {
  if (!activeWorker) {
    const workerUrl = new URL(assetUrl('js/pdf2md-worker.js'), document.baseURI).href;
    activeWorker = new Worker(workerUrl);
  }
  return activeWorker;
}

function terminateWorker(): void {
  if (activeWorker) {
    activeWorker.terminate();
    activeWorker = null;
  }
}

function updateProgressModal(
  host: Pdf2MdHostCallbacks,
  fileName: string,
  progress: ConvertProgress
): void {
  const nameEl = document.getElementById('pdf2md-modal-filename');
  const statusEl = document.getElementById('pdf2md-modal-status');
  const barEl = document.getElementById('pdf2md-progress-fill');

  if (nameEl) nameEl.textContent = fileName;
  const total = progress.totalPages;
  const current = progress.currentPage;
  let statusText = host.t('pdf2md.phaseOpening');
  let ratio = 0.06;

  if (progress.phase === 'parsing') {
    statusText = host.t('pdf2md.phaseParsing', { current, total });
    // safe-div: 三項演算子で total > 0 を検証済み
    ratio = total > 0 ? Math.min(0.92, ((current - 0.5) / total) * 0.9) : 0.2;
  } else if (progress.phase === 'encoding') {
    statusText = host.t('pdf2md.phaseEncoding', { current, total });
    // safe-div: 三項演算子で total > 0 を検証済み
    ratio = total > 0 ? Math.min(0.95, (current / total) * 0.92) : 0.6;
  } else if (progress.phase === 'building' || progress.phase === 'done') {
    statusText = host.t('pdf2md.phaseBuilding');
    ratio = 1;
  }

  if (statusEl) statusEl.textContent = statusText;
  if (barEl) barEl.style.width = `${Math.round(ratio * 100)}%`;
}

export interface ConvertPdfWebOptions {
  pages?: number[];
  pageRange?: { start?: number; end?: number };
  pageRangeInput?: string;
}

export async function convertPdfFileInWeb(
  file: File,
  format: RasterImageFormat,
  host: Pdf2MdHostCallbacks,
  options?: ConvertPdfWebOptions
): Promise<boolean> {
  let targetPages: number[] | undefined = options?.pages;
  if (!targetPages && typeof options?.pageRangeInput === 'string') {
    const parsed = parsePageRangeInput(options.pageRangeInput);
    if (!parsed.ok) {
      const msgKey =
        'error' in parsed && parsed.error === 'reversed_range'
          ? 'pdf2md.pageRangeReversedToast'
          : 'pdf2md.pageRangeInvalidToast';
      host.showToast(host.t(msgKey), 4000);
      return false;
    }
    targetPages = parsed.pages ?? undefined;
  }

  const requestId = ++activeRequestId;
  const baseName = sanitizeBaseName(file.name);

  updateProgressModal(host, file.name, { phase: 'opening', currentPage: 0, totalPages: 0 });
  host.setModalOpen('pdf2md-modal', true);

  const cancelBtn = document.getElementById('pdf2md-cancel-btn');
  let cancelledByUser = false;

  const onCancelClick = (): void => {
    cancelledByUser = true;
    terminateWorker();
    if (activeCancelReject) {
      activeCancelReject();
    }
  };
  cancelBtn?.addEventListener('click', onCancelClick, { once: true });

  try {
    const buffer = await file.arrayBuffer();
    if (cancelledByUser) {
      host.showToast(host.t('pdf2md.cancelledToast'));
      return false;
    }

    const pdfBytes = new Uint8Array(buffer);
    const wasmBaseUrl = new URL(assetUrl('js/pdf2md/'), document.baseURI).href;
    const cMapUrl = new URL(assetUrl('js/pdf2md/cmaps/'), document.baseURI).href;
    const standardFontDataUrl = new URL(
      assetUrl('js/pdf2md/standard_fonts/'),
      document.baseURI
    ).href;

    const worker = ensureWorker();

    const result = await new Promise<ConvertResult>((resolve, reject) => {
      activeCancelReject = () => {
        const abortErr = new Error('Cancelled');
        abortErr.name = 'AbortError';
        reject(abortErr);
      };

      const handleMessage = (ev: MessageEvent<WorkerOutboundMessage>): void => {
        const data = ev.data;
        if (!data || data.requestId !== requestId) return;
        if (data.type === 'progress') {
          updateProgressModal(host, file.name, data.progress);
        } else if (data.type === 'result') {
          cleanup();
          resolve(data.result);
        } else if (data.type === 'error') {
          cleanup();
          const err = new Error(data.message);
          err.name = data.name;
          reject(err);
        }
      };

      const handleError = (ev: ErrorEvent): void => {
        cleanup();
        terminateWorker();
        reject(new Error(ev.message || 'PDF worker execution failed.'));
      };

      const cleanup = (): void => {
        activeCancelReject = null;
        worker.removeEventListener('message', handleMessage);
        worker.removeEventListener('error', handleError);
      };

      worker.addEventListener('message', handleMessage);
      worker.addEventListener('error', handleError);
      worker.postMessage(
        {
          type: 'convert',
          requestId,
          pdfBytes,
          sourceName: file.name,
          defaultImageFormat: format,
          wasmBaseUrl,
          cMapUrl,
          standardFontDataUrl,
          pages: targetPages,
          pageRange: options?.pageRange,
        },
        [pdfBytes.buffer]
      );
    });

    const virtualFolder = createVirtualOpenedFolder(baseName, result);
    // 必ず setOpenedFolder(skipRender) → applyLoadedMarkdown(folderPath 非 null) の順で適用し相対画像を解決する
    host.setOpenedFolder(virtualFolder, false, { skipRender: true });
    host.applyLoadedMarkdown(
      result.markdown,
      virtualFolder.pdf2mdMarkdownPath,
      virtualFolder.pdf2mdMarkdownPath,
      false,
      'utf-8',
      false
    );

    host.showToast(
      host.t('pdf2md.completedToast', {
        name: file.name,
        pages: result.metadata.total_pages,
        textBlocks: result.metadata.summary.text_blocks,
        imageBlocks: result.metadata.summary.image_blocks,
      }),
      4500
    );
    return true;
  } catch (err: any) {
    if (cancelledByUser || err?.name === 'AbortError') {
      host.showToast(host.t('pdf2md.cancelledToast'));
      return false;
    }
    if (err?.name === 'RangeError') {
      host.showToast(host.t('pdf2md.pageRangeOutOfRangeToast', { name: file.name }), 4500);
      return false;
    }
    console.error('PDF conversion failed:', err);
    host.showToast(host.t('pdf2md.failedToast', { name: file.name }), 4500);
    return false;
  } finally {
    cancelBtn?.removeEventListener('click', onCancelClick);
    activeCancelReject = null;
    host.setModalOpen('pdf2md-modal', false);
  }
}

export function saveVirtualPdfFolderZip(
  openedFolder: any,
  host: Pick<Pdf2MdHostCallbacks, 'getCurrentMarkdown' | 'downloadBlob' | 'showToast' | 't'>
): boolean {
  if (!openedFolder || !openedFolder.isPdf2MdVirtual || typeof openedFolder.exportZipBytes !== 'function') {
    return false;
  }
  const latestMd = host.getCurrentMarkdown();
  const zipBytes = openedFolder.exportZipBytes(latestMd) as Uint8Array;
  const zipFileName = `${openedFolder.pdf2mdBaseName || 'converted'}-markdown.zip`;
  const zipBuffer = zipBytes.buffer.slice(
    zipBytes.byteOffset,
    zipBytes.byteOffset + zipBytes.byteLength
  ) as ArrayBuffer;
  host.downloadBlob(zipBuffer, zipFileName, 'application/zip');
  host.showToast(host.t('pdf2md.savedZipToast', { name: zipFileName }));
  return true;
}

export async function inspectPdfFileInWeb(file: File): Promise<PdfPageLabelsInfo | null> {
  try {
    const buffer = await file.arrayBuffer();
    const pdfBytes = new Uint8Array(buffer);
    const requestId = ++activeRequestId;
    const worker = ensureWorker();

    return await new Promise<PdfPageLabelsInfo | null>(resolve => {
      const handleMessage = (ev: MessageEvent<WorkerOutboundMessage>): void => {
        const data = ev.data;
        if (!data || data.requestId !== requestId) return;
        if (data.type === 'inspectResult') {
          cleanup();
          resolve(data.info);
        } else if (data.type === 'error') {
          cleanup();
          resolve(null);
        }
      };

      const handleError = (): void => {
        cleanup();
        resolve(null);
      };

      const cleanup = (): void => {
        worker.removeEventListener('message', handleMessage);
        worker.removeEventListener('error', handleError);
      };

      worker.addEventListener('message', handleMessage);
      worker.addEventListener('error', handleError);
      worker.postMessage({ type: 'inspect', requestId, pdfBytes }, [pdfBytes.buffer]);
    });
  } catch {
    return null;
  }
}

export function cancelActivePdfConversion(): boolean {
  if (!activeCancelReject) return false;
  terminateWorker();
  activeCancelReject();
  return true;
}

export const LucivoPdf2Md = {
  convertPdfFileInWeb,
  inspectPdfFileInWeb,
  saveVirtualPdfFolderZip,
  cancelActivePdfConversion,
  createVirtualOpenedFolder,
  parsePageRangeInput,
  parsePageRangeInputByLabels,
  formatPhysicalPageSummary,
};

if (typeof window !== 'undefined') {
  (window as unknown as Record<string, unknown>).LucivoPdf2Md = LucivoPdf2Md;
}
