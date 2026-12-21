import {
  createWorker,
  OEM,
  PSM,
  type Worker as TesseractWorker,
} from 'tesseract.js';

import { decodeImage } from './image';
import { prepareTesseractAssets, tesseractAssets } from './tesseract-assets';
import type { OcrProgress, OcrResult, Quad, Rotation } from './types';

function abortable<T>(
  pending: Promise<T>,
  signal: AbortSignal,
  onLate?: (value: T) => void
): Promise<T> {
  return new Promise((resolve, reject) => {
    const abort = () =>
      reject(new DOMException('OCR cancelled.', 'AbortError'));
    signal.addEventListener('abort', abort, { once: true });
    if (signal.aborted) abort();
    pending.then(
      (value) => {
        signal.removeEventListener('abort', abort);
        if (signal.aborted) onLate?.(value);
        else resolve(value);
      },
      (error) => {
        signal.removeEventListener('abort', abort);
        reject(error);
      }
    );
  });
}

export class TesseractClient {
  #worker?: TesseractWorker;
  #operation?: AbortController;
  #report?: (value: OcrProgress) => void;

  async initialize(progress?: (value: OcrProgress) => void) {
    if (this.#worker) return 0;
    if (this.#operation)
      throw new Error('An OCR operation is already running.');
    const controller = new AbortController();
    this.#operation = controller;
    const { signal } = controller;
    const start = performance.now();
    try {
      await prepareTesseractAssets(signal, progress);
      signal.throwIfAborted();
      progress?.({ stage: 'initialize' });

      const pending = createWorker(['tam', 'eng'], OEM.LSTM_ONLY, {
        corePath: tesseractAssets.runtimePath + '/tesseract-core-lstm.wasm.js',
        workerPath: tesseractAssets.runtimePath + '/worker.min.js',
        langPath: tesseractAssets.modelPath,
        workerBlobURL: false,
        cacheMethod: 'none',
        gzip: false,
        logger: ({ status, progress: fraction }) => {
          if (status === 'recognizing text')
            this.#report?.({
              stage: 'recognize',
              total: 100,
              completed: Math.round(fraction * 100),
            });
        },
        errorHandler: () => undefined,
      });
      const worker = await abortable(pending, signal, (late) => {
        void late.terminate();
      });
      if (signal.aborted) {
        await worker.terminate();
        signal.throwIfAborted();
      }
      this.#worker = worker;
      await worker.setParameters({ tessedit_pageseg_mode: PSM.AUTO });
      return performance.now() - start;
    } finally {
      if (this.#operation === controller) this.#operation = undefined;
    }
  }

  async recognize(
    image: Blob,
    rotation: Rotation,
    progress?: (value: OcrProgress) => void
  ): Promise<OcrResult> {
    if (!this.#worker || this.#operation)
      throw new Error('OCR engine is not ready.');
    const controller = new AbortController();
    this.#operation = controller;
    this.#report = progress;
    const started = performance.now();
    let context: Awaited<ReturnType<typeof decodeImage>> | undefined;
    try {
      progress?.({ stage: 'decode' });
      context = await decodeImage(image, rotation);
      controller.signal.throwIfAborted();
      const width = context.canvas.width;
      const height = context.canvas.height;
      progress?.({ stage: 'recognize', completed: 0, total: 100 });
      const { data } = await abortable(
        this.#worker.recognize(context.canvas, {}, { blocks: true }),
        controller.signal
      );
      controller.signal.throwIfAborted();
      const regions = (data.blocks ?? []).flatMap((block) =>
        block.paragraphs.flatMap((paragraph) =>
          paragraph.lines.map((line) => {
            const { x0, y0, x1, y1 } = line.bbox;
            const box: Quad = [
              { x: x0, y: y0 },
              { x: x1, y: y0 },
              { x: x1, y: y1 },
              { x: x0, y: y1 },
            ];
            return {
              box,
              detectionConfidence: 0,
              confidence: line.confidence / 100,
              text: line.text.trim().normalize('NFC'),
            };
          })
        )
      );
      return {
        text: data.text.trim().normalize('NFC'),
        regions,
        width,
        height,
        provider: 'wasm',
        durationMs: performance.now() - started,
        truncated: false,
      };
    } finally {
      if (context) {
        context.canvas.width = 1;
        context.canvas.height = 1;
      }
      if (this.#operation === controller) this.#operation = undefined;
      this.#report = undefined;
    }
  }

  cancel() {
    this.#operation?.abort();
    this.#operation = undefined;
    const worker = this.#worker;
    this.#worker = undefined;
    void worker?.terminate().catch(() => undefined);
  }

  dispose() {
    this.cancel();
  }

  async removeModels() {
    this.dispose();
    await caches.delete(tesseractAssets.cache);
  }
}
