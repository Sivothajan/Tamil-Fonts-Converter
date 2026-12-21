import { decodeImage, detectionPixels } from '@/features/converter/ocr/image';
import {
  handwritingAssets,
  ocrAssets,
} from '@/features/converter/ocr/manifest';
import type {
  ExecutionProvider,
  OcrImage,
  OcrProgress,
  OcrRequest,
  OcrResponse,
  OcrResult,
  Rotation,
} from '@/features/converter/ocr/types';

type Terminal = Extract<OcrResponse, { type: 'result' | 'ready' }>;

/**
 * One worker and at most one operation per client. Termination also interrupts
 * synchronous WASM inference and frees the worker's entire WASM heap.
 */
export class OcrClient {
  #worker?: Worker;
  #cancel?: () => void;
  #workerCanvas = true;
  #preparation?: AbortController;
  #handwriting: boolean;
  constructor(handwriting = false) {
    this.#handwriting = handwriting;
  }

  async removeModels() {
    this.dispose();
    if (typeof caches !== 'undefined') {
      await Promise.all(
        (await caches.keys())
          .filter(
            (key) =>
              key ===
              (this.#handwriting ? handwritingAssets.cache : ocrAssets.cache)
          )
          .map((key) => caches.delete(key))
      );
    }
  }

  async initialize(
    progress?: (update: OcrProgress) => void,
    provider: ExecutionProvider = 'wasm'
  ) {
    const response = await this.#request(
      { action: 'initialize', provider, handwriting: this.#handwriting },
      progress
    );
    if (response.type !== 'ready')
      throw new Error('Unexpected OCR initialization response.');
    this.#workerCanvas = response.workerCanvas;
    return response.initializationMs;
  }

  async recognize(
    image: Blob,
    rotation: Rotation,
    progress?: (update: OcrProgress) => void
  ): Promise<OcrResult> {
    let input: OcrImage = { image, rotation };
    const transfers: Transferable[] = [];
    if (!this.#workerCanvas) {
      if (this.#cancel || this.#preparation)
        throw new Error('An OCR operation is already running.');
      const preparation = new AbortController();
      this.#preparation = preparation;
      try {
        progress?.({ stage: 'decode' });
        const start = performance.now();
        const context = await decodeImage(image, rotation);
        try {
          preparation.signal.throwIfAborted();
          const { width, height } = context.canvas;
          const source = context.getImageData(0, 0, width, height);
          const detection = detectionPixels(context.canvas);
          input = {
            source: { width, height, data: source.data },
            detection: {
              width: detection.width,
              height: detection.height,
              data: detection.data,
            },
            decodeMs: performance.now() - start,
          };
          transfers.push(
            source.data.buffer as ArrayBuffer,
            detection.data.buffer as ArrayBuffer
          );
        } finally {
          context.canvas.width = 1;
          context.canvas.height = 1;
        }
      } finally {
        if (this.#preparation === preparation) this.#preparation = undefined;
      }
    }
    const response = await this.#request(
      { action: 'recognize', ...input },
      progress,
      transfers
    );
    if (response.type !== 'result')
      throw new Error('Unexpected OCR recognition response.');
    return response.result;
  }

  cancel() {
    this.#preparation?.abort();
    this.#preparation = undefined;
    this.#cancel?.();
    this.#worker?.terminate();
    this.#worker = undefined;
  }

  dispose() {
    this.cancel();
  }

  async #request(
    request: OcrRequest,
    progress?: (update: OcrProgress) => void,
    transfers: Transferable[] = []
  ): Promise<Terminal> {
    if (this.#cancel || this.#preparation)
      throw new Error('An OCR operation is already running.');
    if (
      !globalThis.isSecureContext ||
      typeof Worker === 'undefined' ||
      typeof WebAssembly === 'undefined'
    ) {
      throw new Error(
        'Tamil OCR requires HTTPS and a browser with Web Workers and WebAssembly.'
      );
    }
    const worker = (this.#worker ??= new Worker(ocrAssets.worker, {
      type: 'module',
    }));
    return new Promise((resolve, reject) => {
      const cleanup = () => {
        this.#cancel = undefined;
        worker.removeEventListener('message', onMessage);
        worker.removeEventListener('error', onError);
        worker.removeEventListener('messageerror', onError);
      };
      const onMessage = ({ data }: MessageEvent<OcrResponse>) => {
        if (data.type === 'progress') {
          progress?.(data.progress);
          return;
        }
        cleanup();
        if (data.type === 'error') {
          if (request.action === 'initialize') this.dispose();
          reject(new Error(data.message));
        } else {
          resolve(data);
        }
      };
      const onError = () => {
        cleanup();
        this.dispose();
        reject(
          new Error(
            'Could not start the OCR worker. Reopen this page or reconnect and try again.'
          )
        );
      };
      this.#cancel = () => {
        cleanup();
        reject(new DOMException('OCR cancelled.', 'AbortError'));
      };
      worker.addEventListener('message', onMessage);
      worker.addEventListener('error', onError);
      worker.addEventListener('messageerror', onError);
      try {
        worker.postMessage(request, transfers);
      } catch (error) {
        cleanup();
        reject(error);
      }
    });
  }
}
