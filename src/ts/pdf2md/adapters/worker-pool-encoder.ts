// Stage 3b: Web Worker プールを用いた並列 WASM 画像エンコーダ（COOP/COEP 不要、非対応時はインラインへフォールバック）

import type { EncoderWorkerInboundMessage, EncoderWorkerOutboundMessage } from '../encoder-worker';
import type { EncodeOptions, IImageEncoder, RasterImageFormat, RgbaBitmap } from '../types';

export interface WorkerPoolEncoderOptions {
  workerUrl: string;
  wasmBaseUrl: string;
  fallbackEncoder: IImageEncoder;
  maxWorkers?: number;
}

interface PendingJob {
  jobId: number;
  bitmap: RgbaBitmap;
  format: RasterImageFormat;
  options?: EncodeOptions;
  resolve: (bytes: Uint8Array) => void;
  reject: (err: Error) => void;
}

interface WorkerSlot {
  worker: Worker;
  busy: boolean;
  activeJob: PendingJob | null;
}

function resolvePoolSize(maxWorkers: number): number {
  const hw =
    typeof navigator !== 'undefined' && typeof navigator.hardwareConcurrency === 'number'
      ? navigator.hardwareConcurrency
      : 4;
  // PDF.js 解析スレッド用に 1 コア残しつつ 2〜maxWorkers の範囲で並列化
  return Math.max(1, Math.min(maxWorkers, Math.max(2, hw - 1)));
}

export class WorkerPoolImageEncoder implements IImageEncoder {
  readonly concurrency: number;
  private readonly workerUrl: string;
  private readonly wasmBaseUrl: string;
  private readonly fallbackEncoder: IImageEncoder;
  private slots: WorkerSlot[] = [];
  private queue: PendingJob[] = [];
  private nextJobId = 1;
  private initialized = false;
  private useFallback = false;

  constructor(options: WorkerPoolEncoderOptions) {
    this.workerUrl = options.workerUrl;
    this.wasmBaseUrl = options.wasmBaseUrl;
    this.fallbackEncoder = options.fallbackEncoder;
    const maxWorkers = options.maxWorkers ?? 4;
    this.concurrency = typeof Worker === 'undefined' ? 1 : resolvePoolSize(maxWorkers);
    if (typeof Worker === 'undefined' || this.concurrency <= 1) {
      this.useFallback = true;
    }
  }

  private ensurePool(): boolean {
    if (this.useFallback) return false;
    if (this.initialized) return this.slots.length > 0;
    this.initialized = true;

    const created: WorkerSlot[] = [];
    try {
      for (let i = 0; i < this.concurrency; i += 1) {
        const worker = new Worker(this.workerUrl);
        const slot: WorkerSlot = { worker, busy: false, activeJob: null };
        worker.onmessage = (ev: MessageEvent<EncoderWorkerOutboundMessage>) => {
          this.handleWorkerMessage(slot, ev.data);
        };
        worker.onerror = () => {
          this.handleWorkerFailure(slot);
        };
        created.push(slot);
      }
      this.slots = created;
      return true;
    } catch {
      for (const slot of created) {
        try {
          slot.worker.terminate();
        } catch {
          // ignore
        }
      }
      this.slots = [];
      this.useFallback = true;
      return false;
    }
  }

  private handleWorkerMessage(slot: WorkerSlot, msg: EncoderWorkerOutboundMessage): void {
    const job = slot.activeJob;
    if (!job || !msg || msg.jobId !== job.jobId) return;
    slot.activeJob = null;
    slot.busy = false;
    if (msg.type === 'encoded') {
      const bytes =
        msg.bytes instanceof Uint8Array ? msg.bytes : new Uint8Array(msg.bytes as ArrayBuffer);
      job.resolve(bytes);
    } else {
      job.reject(new Error(msg.message || 'Worker image encoding failed.'));
    }
    this.drainQueue();
  }

  private handleWorkerFailure(slot: WorkerSlot): void {
    const failedJob = slot.activeJob;
    slot.activeJob = null;
    slot.busy = false;
    try {
      slot.worker.terminate();
    } catch {
      // ignore
    }
    this.slots = this.slots.filter(s => s !== slot);

    if (this.slots.length === 0) {
      this.useFallback = true;
    }

    if (failedJob) {
      // Worker 起動直後の CSP / ロード失敗でもフォールバックで確実に救済する
      if (failedJob.bitmap.data.byteLength > 0) {
        this.fallbackEncoder
          .encode(failedJob.bitmap, failedJob.format, failedJob.options)
          .then(failedJob.resolve, failedJob.reject);
      } else {
        failedJob.reject(new Error('Image encoder worker terminated unexpectedly.'));
      }
    }
    this.drainQueue();
  }

  private dispatch(slot: WorkerSlot, job: PendingJob): void {
    slot.busy = true;
    slot.activeJob = job;

    const raw = job.bitmap.data;
    const transferableData =
      raw.byteOffset === 0 && raw.byteLength === raw.buffer.byteLength
        ? raw
        : raw.slice();
    const payload: EncoderWorkerInboundMessage = {
      type: 'encode',
      jobId: job.jobId,
      width: job.bitmap.width,
      height: job.bitmap.height,
      data: transferableData,
      format: job.format,
      options: job.options,
      wasmBaseUrl: this.wasmBaseUrl,
    };
    const transfer: Transferable[] =
      transferableData.buffer.byteLength > 0 ? [transferableData.buffer] : [];
    slot.worker.postMessage(payload, transfer);
  }

  private drainQueue(): void {
    if (this.useFallback) {
      while (this.queue.length > 0) {
        const job = this.queue.shift()!;
        this.fallbackEncoder
          .encode(job.bitmap, job.format, job.options)
          .then(job.resolve, job.reject);
      }
      return;
    }
    for (const slot of this.slots) {
      if (this.queue.length === 0) break;
      if (!slot.busy) {
        const job = this.queue.shift()!;
        this.dispatch(slot, job);
      }
    }
  }

  async warmup(format: RasterImageFormat): Promise<void> {
    if (!this.ensurePool()) {
      await this.fallbackEncoder.warmup?.(format);
      return;
    }
    const msg: EncoderWorkerInboundMessage = {
      type: 'warmup',
      format,
      wasmBaseUrl: this.wasmBaseUrl,
    };
    for (const slot of this.slots) {
      slot.worker.postMessage(msg);
    }
  }

  encode(
    bitmap: RgbaBitmap,
    format: RasterImageFormat,
    options?: EncodeOptions
  ): Promise<Uint8Array> {
    if (!this.ensurePool()) {
      return this.fallbackEncoder.encode(bitmap, format, options);
    }
    return new Promise<Uint8Array>((resolve, reject) => {
      const job: PendingJob = {
        jobId: this.nextJobId++,
        bitmap,
        format,
        options,
        resolve,
        reject,
      };
      this.queue.push(job);
      this.drainQueue();
    });
  }

  dispose(): void {
    const abortErr = new Error('Encoder worker pool disposed.');
    abortErr.name = 'AbortError';
    for (const slot of this.slots) {
      if (slot.activeJob) {
        slot.activeJob.reject(abortErr);
        slot.activeJob = null;
      }
      try {
        slot.worker.terminate();
      } catch {
        // ignore
      }
    }
    this.slots = [];
    while (this.queue.length > 0) {
      this.queue.shift()!.reject(abortErr);
    }
    this.initialized = false;
  }
}
