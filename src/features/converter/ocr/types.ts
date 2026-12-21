export type Point = { x: number; y: number };
export type Quad = [Point, Point, Point, Point];
export type Rotation = 0 | 90 | 180 | 270;
export type ExecutionProvider = 'wasm';
export type OcrPixels = {
  width: number;
  height: number;
  data: Uint8ClampedArray<ArrayBufferLike>;
};

export type OcrRegion = {
  box: Quad;
  detectionConfidence: number;
  text: string;
  confidence: number;
};

export type OcrResult = {
  text: string;
  regions: OcrRegion[];
  width: number;
  height: number;
  provider: ExecutionProvider;
  durationMs: number;
  truncated: boolean;
};

export type OcrProgress =
  | {
      stage: 'download' | 'verify' | 'cache';
      asset: string;
      loaded: number;
      downloaded: number;
      total: number;
      bytesPerSecond?: number;
      secondsRemaining?: number;
    }
  | {
      stage:
        'prepare' | 'initialize' | 'shell' | 'decode' | 'detect' | 'assemble';
    }
  | { stage: 'recognize'; completed: number; total: number };

export type OcrImage =
  | { image: Blob; rotation: Rotation }
  | { source: OcrPixels; detection: OcrPixels; decodeMs: number };

export type OcrRequest =
  | { action: 'initialize'; provider: ExecutionProvider; handwriting?: boolean }
  | ({ action: 'recognize' } & OcrImage);

export type OcrResponse =
  | { type: 'progress'; progress: OcrProgress }
  | { type: 'ready'; initializationMs: number; workerCanvas: boolean }
  | { type: 'result'; result: OcrResult }
  | { type: 'error'; message: string };
