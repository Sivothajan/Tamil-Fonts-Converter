import { matchesOcrAsset } from './assets';
import type { OcrProgress } from './types';

const modelPath = '/ocr-models/tesseract-best-ta-1';
const runtimePath = '/ocr-runtime/tesseract-7.0.0';
const weights = [
  {
    path: modelPath + '/tam.traineddata',
    bytes: 6023201,
    sha256: '4b9ce85987f629dd31eaf87443a1646452a43cdf91fcf05e017382ad595dcb9e',
  },
  {
    path: modelPath + '/eng.traineddata',
    bytes: 15400601,
    sha256: '8280aed0782fe27257a68ea10fe7ef324ca0f8d85bd2fd145d1c2b560bcb66ba',
  },
];
const runtime = [
  {
    path: runtimePath + '/worker.min.js',
    bytes: 111307,
    sha256: '576b7df7e3393e137e51849357c9adb53fe7ac1bb69bfa06cf3d61520f182c6d',
  },
  {
    path: runtimePath + '/tesseract-core-lstm.wasm.js',
    bytes: 3896484,
    sha256: 'eef5f8b2f8e20e150680b20adaec4a60babafee3adbe8a94583c81fee46e8680',
  },
  {
    path: runtimePath + '/tesseract-core-simd-lstm.wasm.js',
    bytes: 3899472,
    sha256: 'c58b46a4c796c0b8afccf77591d5b875b6896b45d402bbce8caa6f5362447b38',
  },
  {
    path: runtimePath + '/tesseract-core-relaxedsimd-lstm.wasm.js',
    bytes: 3905767,
    sha256: '861a536cf9ef8e63cb644d57bab39c388f37f7d6b6f60024b741c5f6b39a59b3',
  },
];

export const tesseractAssets = {
  cache: 'tfc-tesseract-best-tamil-v1',
  modelPath,
  runtimePath,
  files: [...weights, ...runtime],
  runtime,
};
export const tesseractDownloadBytes = tesseractAssets.files.reduce(
  (sum, asset) => sum + asset.bytes,
  0
);
export const isTesseractAssetPath = (path: string) =>
  tesseractAssets.files.some((asset) => asset.path === path);

export async function inspectTesseractAssets() {
  if (
    typeof caches === 'undefined' ||
    !(await caches.has(tesseractAssets.cache))
  )
    return { status: 'missing' as const, bytes: 0 };
  const cache = await caches.open(tesseractAssets.cache);
  let bytes = 0;
  let entries = 0;
  for (const asset of tesseractAssets.files) {
    const response = await cache.match(asset.path);
    if (!response) continue;
    entries++;
    const data = await response.arrayBuffer().catch(() => undefined);
    if (data && (await matchesOcrAsset(data, asset))) bytes += asset.bytes;
  }
  return {
    status:
      bytes === tesseractDownloadBytes
        ? ('cached' as const)
        : entries
          ? ('incomplete' as const)
          : ('missing' as const),
    bytes,
  };
}

export async function prepareTesseractAssets(
  signal: AbortSignal,
  progress?: (value: OcrProgress) => void
) {
  const store = await caches.open(tesseractAssets.cache);
  let loaded = 0;
  let downloaded = 0;
  const data = new Map<string, ArrayBuffer>();
  for (const asset of tesseractAssets.files) {
    signal.throwIfAborted();
    const report = (
      stage: 'download' | 'verify' | 'cache',
      current: number,
      transferred = 0
    ) =>
      progress?.({
        stage,
        asset: asset.path.split('/').at(-1)!,
        loaded: loaded + current,
        downloaded: downloaded + transferred,
        total: tesseractDownloadBytes,
      });
    const cached = await store.match(asset.path);
    let bytes = await cached?.arrayBuffer().catch(() => undefined);
    if (!bytes || !(await matchesOcrAsset(bytes, asset))) {
      if (cached) await store.delete(asset.path);
      report('download', 0);
      const response = await fetch(asset.path, {
        cache: 'reload',
        redirect: 'error',
        signal,
      });
      if (!response.ok || !response.body)
        throw new Error('Could not download ' + asset.path);
      const reader = response.body.getReader();
      const buffer = new Uint8Array(asset.bytes);
      let offset = 0;
      try {
        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          signal.throwIfAborted();
          if (offset + value.length > buffer.length)
            throw new Error('Unexpected OCR asset size.');
          buffer.set(value, offset);
          offset += value.length;
          report('download', offset, offset);
        }
      } finally {
        await reader.cancel().catch(() => undefined);
        reader.releaseLock();
      }
      if (offset !== buffer.length) throw new Error('Incomplete OCR asset.');
      bytes = buffer.buffer;
      report('verify', offset, offset);
      if (!(await matchesOcrAsset(bytes, asset)))
        throw new Error('OCR asset integrity check failed.');
      downloaded += offset;
      signal.throwIfAborted();
      await store.put(
        asset.path,
        new Response(bytes, {
          headers: {
            'Content-Type': asset.path.endsWith('.js')
              ? 'application/javascript'
              : 'application/octet-stream',
          },
        })
      );
    }
    signal.throwIfAborted();
    if (asset.path.endsWith('.traineddata')) data.set(asset.path, bytes);
    loaded += asset.bytes;
    report('cache', 0);
  }
  return data;
}
