import {
  type OcrAssetPack,
  ocrAssets,
} from '@/features/converter/ocr/manifest';
import type { OcrProgress } from '@/features/converter/ocr/types';

type Asset = { path: string; bytes: number; sha256: string };

export async function matchesOcrAsset(data: ArrayBuffer, asset: Asset) {
  if (data.byteLength !== asset.bytes) return false;
  const digest = await crypto.subtle.digest('SHA-256', data);
  return (
    Array.from(new Uint8Array(digest), (byte) =>
      byte.toString(16).padStart(2, '0')
    ).join('') === asset.sha256
  );
}

async function downloadAsset(asset: Asset, onBytes: (loaded: number) => void) {
  const response = await fetch(asset.path, {
    cache: 'reload',
    redirect: 'error',
  }).catch(() => undefined);
  if (!response?.ok || !response.body) {
    throw new Error(
      `Could not download ${asset.path.split('/').at(-1)}. Reconnect and try again.`
    );
  }
  const output = new Uint8Array(asset.bytes);
  const reader = response.body.getReader();
  let size = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      if (size + value.byteLength > output.length) {
        await reader.cancel();
        throw new Error('The OCR download has an unexpected size. Try again.');
      }
      output.set(value, size);
      size += value.byteLength;
      onBytes(size);
    }
  } finally {
    reader.releaseLock();
  }
  if (size !== output.length) {
    throw new Error(
      'The OCR download did not pass its integrity check. Try again.'
    );
  }
  return output.buffer;
}

export async function loadOcrAssets(
  onProgress: (progress: OcrProgress) => void,
  pack: OcrAssetPack = ocrAssets
) {
  const ocrDownloadBytes = Object.values(pack.files).reduce(
    (total, file) => total + file.bytes,
    0
  );
  const cache = await caches.open(pack.cache).catch(() => undefined);
  const output = new Map<keyof typeof ocrAssets.files, ArrayBuffer>();
  let loaded = 0;
  let downloaded = 0;
  for (const key of Object.keys(
    pack.files
  ) as (keyof typeof ocrAssets.files)[]) {
    const asset = pack.files[key];
    const name = asset.path.split('/').at(-1)!;
    const report = (
      stage: 'download' | 'verify' | 'cache',
      bytes = 0,
      transferred = 0,
      bytesPerSecond?: number
    ) =>
      onProgress({
        stage,
        asset: name,
        loaded: loaded + bytes,
        downloaded: downloaded + transferred,
        total: ocrDownloadBytes,
        bytesPerSecond,
        secondsRemaining:
          bytesPerSecond && (asset.bytes - bytes) / bytesPerSecond,
      });
    const cached = await cache?.match(asset.path);
    let data = await cached?.arrayBuffer().catch(() => undefined);
    if (data) report('verify');
    if (!data || !(await matchesOcrAsset(data, asset))) {
      if (cached) await cache?.delete(asset.path);
      let lastUpdate = -Infinity;
      let started: number | undefined;
      let initialBytes = 0;
      report('download');
      data = await downloadAsset(asset, (bytes) => {
        const now = performance.now();
        if (started === undefined) {
          started = now;
          initialBytes = bytes;
        }
        if (now - lastUpdate < 100 && bytes !== asset.bytes) return;
        lastUpdate = now;
        const elapsed = (now - started) / 1000;
        report(
          'download',
          bytes,
          bytes,
          elapsed >= 1.5 && bytes < asset.bytes
            ? (bytes - initialBytes) / elapsed
            : undefined
        );
      });
      downloaded += data.byteLength;
      report('verify', data.byteLength);
      if (!(await matchesOcrAsset(data, asset))) {
        throw new Error(
          `Integrity check failed for ${name}. Retry the download.`
        );
      }
      // A full storage quota still permits OCR in the current worker.
      if (cache) report('cache', data.byteLength);
      await cache?.put(asset.path, new Response(data)).catch(() => undefined);
    }
    loaded += asset.bytes;
    output.set(key, data);
  }
  return {
    dictionary: output.get('dictionary')!,
    detection: output.get('detection')!,
    recognition: output.get('recognition')!,
    wasm: output.get('wasm')!,
  };
}

export type OcrAssetStatus = 'missing' | 'incomplete' | 'cached';

export async function inspectOcrAssets(
  pack: OcrAssetPack = ocrAssets
): Promise<{
  status: OcrAssetStatus;
  bytes: number;
}> {
  const ocrDownloadBytes = Object.values(pack.files).reduce(
    (total, file) => total + file.bytes,
    0
  );
  if (typeof caches === 'undefined' || !(await caches.has(pack.cache))) {
    return { status: 'missing', bytes: 0 };
  }
  const cache = await caches.open(pack.cache);
  let bytes = 0;
  let hasEntries = false;
  for (const asset of Object.values(pack.files)) {
    const entry = await cache.match(asset.path);
    if (!entry) continue;
    hasEntries = true;
    const data = await entry.arrayBuffer().catch(() => undefined);
    if (data && (await matchesOcrAsset(data, asset))) bytes += asset.bytes;
  }
  const status =
    bytes === ocrDownloadBytes
      ? 'cached'
      : hasEntries
        ? 'incomplete'
        : 'missing';
  return { status, bytes };
}
