import { env, InferenceSession, Tensor } from 'onnxruntime-web/wasm';

import { loadOcrAssets } from '@/features/converter/ocr/assets';
import { detectionBoxes, readingRows } from '@/features/converter/ocr/geometry';
import {
  decodeImage,
  detectionPixels,
  detectorInput,
  recognizerInput,
} from '@/features/converter/ocr/image';
import {
  decodeCtc,
  loadDictionary,
} from '@/features/converter/ocr/recognition';
import type {
  ExecutionProvider,
  OcrImage,
  OcrRegion,
  OcrRequest,
  OcrResponse,
} from '@/features/converter/ocr/types';

import {
  decodeHandwritingCtc,
  handwritingInput,
  loadHandwritingVocabulary,
} from './handwriting';
import { handwritingAssets, ocrAssets } from './manifest';

const maxRegions = 200;
const send = (message: OcrResponse) => self.postMessage(message);

async function initialize(provider: ExecutionProvider, handwriting = false) {
  const files = await loadOcrAssets(
    (progress) => send({ type: 'progress', progress }),
    handwriting ? handwritingAssets : ocrAssets
  );
  send({ type: 'progress', progress: { stage: 'initialize' } });
  const start = performance.now();
  const dictionary = handwriting
    ? loadHandwritingVocabulary(files.dictionary)
    : loadDictionary(files.dictionary);
  env.wasm.numThreads = 1;
  env.wasm.wasmBinary = files.wasm;
  const options = { executionProviders: [provider] };
  const detector = await InferenceSession.create(files.detection, options);
  try {
    const recognizer = await InferenceSession.create(
      files.recognition,
      options
    );
    return {
      detector,
      recognizer,
      dictionary,
      handwriting,
      provider,
      initializationMs: performance.now() - start,
    };
  } catch (error) {
    await detector.release();
    throw error;
  } finally {
    env.wasm.wasmBinary = undefined;
  }
}

type Sessions = Awaited<ReturnType<typeof initialize>>;

async function run(
  session: InferenceSession,
  { tensor, width, height }: ReturnType<typeof detectorInput>
) {
  const input = new Tensor('float32', tensor, [1, 3, height, width]);
  try {
    const outputs = await session.run({ [session.inputNames[0]]: input }, [
      session.outputNames[0],
    ]);
    return outputs[session.outputNames[0]];
  } finally {
    input.dispose();
  }
}

async function recognizeHandwritingLine(
  source: Parameters<typeof handwritingInput>[0],
  box: Parameters<typeof handwritingInput>[1],
  sessions: Sessions
) {
  const { tensor, width, validWidth } = handwritingInput(source, box);
  const x = new Tensor('float32', tensor, [1, 1, 64, width]);
  const w = new Tensor('int64', BigInt64Array.of(BigInt(validWidth)), [1]);
  try {
    const outputs = await sessions.recognizer.run({ x, w }, ['lg', 'ln']);
    try {
      if (
        !(outputs.lg.data instanceof Float32Array) ||
        !(outputs.ln.data instanceof BigInt64Array)
      )
        throw new Error('Invalid handwriting model response.');
      return decodeHandwritingCtc(
        outputs.lg.data,
        outputs.lg.dims,
        Number(outputs.ln.data[0]),
        sessions.dictionary
      );
    } finally {
      Object.values(outputs).forEach((tensor) => tensor.dispose());
    }
  } finally {
    x.dispose();
    w.dispose();
  }
}
async function recognize(input: OcrImage, sessions: Sessions) {
  const start = performance.now() - ('decodeMs' in input ? input.decodeMs : 0);
  if ('image' in input)
    send({ type: 'progress', progress: { stage: 'decode' } });
  const context =
    'image' in input
      ? await decodeImage(input.image, input.rotation)
      : undefined;
  const { width, height } = 'source' in input ? input.source : context!.canvas;
  try {
    send({ type: 'progress', progress: { stage: 'detect' } });
    const pixels =
      'detection' in input ? input.detection : detectionPixels(context!.canvas);
    const output = await run(sessions.detector, detectorInput(pixels));
    let detections;
    try {
      const [batch, channels, rows, columns] = output.dims;
      if (
        batch !== 1 ||
        channels !== 1 ||
        !(output.data instanceof Float32Array) ||
        output.data.length !== rows * columns
      ) {
        throw new Error('The OCR detector returned an unexpected image shape.');
      }
      detections = detectionBoxes(output.data, columns, rows, width, height);
    } finally {
      output.dispose();
    }

    // The lightweight recognizer expects a single line. Preserve normal detector
    // reading order; a wide, single-line crop is an explicit fallback.
    if (
      sessions.handwriting &&
      !detections.regions.length &&
      width / height >= 2
    ) {
      detections.regions.push({
        box: [
          { x: 0, y: 0 },
          { x: width - 1, y: 0 },
          { x: width - 1, y: height - 1 },
          { x: 0, y: height - 1 },
        ],
        detectionConfidence: 0,
      });
    }
    const rows = readingRows(detections.regions);
    const total = Math.min(maxRegions, detections.regions.length);
    const regions: OcrRegion[] = [];
    const lines: string[] = [];
    if (total) {
      const source =
        'source' in input
          ? input.source
          : context!.getImageData(0, 0, width, height);
      for (const row of rows) {
        const fragments: string[] = [];
        for (const box of row) {
          if (regions.length === total) break;
          send({
            type: 'progress',
            progress: { stage: 'recognize', completed: regions.length, total },
          });
          if (sessions.handwriting) {
            const result = await recognizeHandwritingLine(
              source,
              box.box,
              sessions
            );
            regions.push({ ...box, ...result });
            if (result.text) fragments.push(result.text);
            continue;
          }
          const output = await run(
            sessions.recognizer,
            recognizerInput(source, box.box)
          );
          try {
            if (!(output.data instanceof Float32Array)) {
              throw new Error('The OCR recognizer returned unexpected data.');
            }
            const result = decodeCtc(
              output.data,
              output.dims,
              sessions.dictionary
            );
            regions.push({ ...box, ...result });
            if (result.text) fragments.push(result.text);
          } finally {
            output.dispose();
          }
        }
        if (fragments.length) lines.push(fragments.join(' '));
        if (regions.length === total) break;
      }
    }
    return {
      width,
      height,
      text: lines.join('\n'),
      regions,
      durationMs: performance.now() - start,
      provider: sessions.provider,
      truncated: detections.truncated || detections.regions.length > maxRegions,
    };
  } finally {
    if (context) {
      context.canvas.width = 1;
      context.canvas.height = 1;
    }
  }
}

let sessions: Sessions | undefined;
let busy = false;

self.addEventListener('message', async ({ data }: MessageEvent<OcrRequest>) => {
  if (busy) return;
  busy = true;
  try {
    if (data.action === 'initialize') {
      sessions ??= await initialize(data.provider, data.handwriting);
      send({
        type: 'ready',
        initializationMs: sessions.initializationMs,
        workerCanvas: typeof OffscreenCanvas !== 'undefined',
      });
    } else {
      if (!sessions)
        throw new Error('Initialize the OCR model before extracting text.');
      send({
        type: 'result',
        result: await recognize(data, sessions),
      });
    }
  } catch (error) {
    send({
      type: 'error',
      message:
        error instanceof Error
          ? error.message
          : 'The OCR worker could not complete this request.',
    });
  } finally {
    busy = false;
  }
});
