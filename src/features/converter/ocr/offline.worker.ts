/// <reference lib="webworker" />

import { ocrAssets, pdfAssetBase } from '@/features/converter/ocr/manifest';

import { isTesseractAssetPath, tesseractAssets } from './tesseract-assets';

const worker = self as unknown as ServiceWorkerGlobalScope;
const page = '/ocr';

worker.addEventListener('install', (event) =>
  event.waitUntil(worker.skipWaiting())
);
worker.addEventListener('activate', (event) =>
  event.waitUntil(worker.clients.claim())
);

function isShellAsset(path: string) {
  return (
    path.startsWith('/_next/static/') ||
    path.startsWith(pdfAssetBase) ||
    path === ocrAssets.worker ||
    path === '/favicon/favicon-32x32.png'
  );
}

async function saveShell(signal: AbortSignal) {
  const response = await fetch(page, {
    cache: 'reload',
    redirect: 'error',
    signal,
  });
  if (!response.ok)
    throw new Error('Could not load the OCR page for offline use.');
  const html = await response.clone().text();
  const cache = await caches.open(ocrAssets.shellCache);
  const pdfManifest = pdfAssetBase + 'assets.json';
  const previous = await cache.match(page);
  const index = await cache.match(ocrAssets.shellIndex);
  const saved: string[] | undefined = await index
    ?.json()
    .catch(() => undefined);
  const samePage = previous && (await previous.text()) === html;
  const keys = new Set(
    samePage ? (await cache.keys()).map(({ url }) => url) : []
  );
  const isSaved = (path: string) =>
    keys.has(new URL(path, worker.location.origin).href);
  if (samePage && Array.isArray(saved) && saved.every(isSaved)) return;
  const paths = new Set(
    Array.from(
      html.matchAll(/(?:src|href)="(\/_next\/static\/[^"]+)"/g),
      ([, path]) => path
    )
  );
  if (!paths.size) throw new Error('Could not find the OCR page assets.');
  paths.add(ocrAssets.worker);
  paths.add('/favicon/favicon-32x32.png');
  const pdfResponse =
    (samePage && (await cache.match(pdfManifest))) ||
    (await fetch(pdfManifest, { signal }));
  if (!pdfResponse.ok)
    throw new Error('Could not load the offline PDF reader manifest.');
  const pdfFiles: unknown = await pdfResponse.json();
  if (
    !Array.isArray(pdfFiles) ||
    !pdfFiles.every(
      (entry) =>
        typeof entry === 'string' &&
        /^[\w./-]+$/.test(entry) &&
        !entry.includes('..') &&
        !entry.startsWith('/')
    )
  )
    throw new Error('The offline PDF reader manifest is invalid.');
  paths.add(pdfManifest);
  for (const file of pdfFiles) paths.add(pdfAssetBase + file);
  await cache.addAll(
    Array.from(paths)
      .filter((path) => !isSaved(path))
      .map((path) => new Request(path, { cache: 'reload', signal }))
  );
  signal.throwIfAborted();
  await cache.put(page, response);
  await cache.put(
    ocrAssets.shellIndex,
    new Response(JSON.stringify([...paths]))
  );
}

worker.addEventListener('message', (event) => {
  const reply = event.ports[0];
  if (event.data !== 'prepare-ocr-shell' || !reply) return;
  const controller = new AbortController();
  reply.onmessage = ({ data }) => {
    if (data === 'cancel') controller.abort();
  };
  event.waitUntil(
    saveShell(controller.signal)
      .then(
        () => reply.postMessage(true),
        () => reply.postMessage(false)
      )
      .finally(() => reply.close())
  );
});

worker.addEventListener('fetch', (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== worker.location.origin) return;
  if (isTesseractAssetPath(url.pathname)) {
    event.respondWith(
      (async () => {
        const saved = await caches.match(request, {
          cacheName: tesseractAssets.cache,
        });
        return saved ?? fetch(request);
      })()
    );
    return;
  }
  const navigation = request.mode === 'navigate' && url.pathname === page;
  if (!navigation && !isShellAsset(url.pathname)) return;
  event.respondWith(
    (async () => {
      if (navigation) {
        try {
          const response = await fetch(request);
          if (response.status >= 200 && response.status < 500) return response;
        } catch {
          // Offline navigation uses the locally saved OCR document.
        }
        return (
          (await caches.match(page, { cacheName: ocrAssets.shellCache })) ??
          Response.error()
        );
      }
      // Turbopack production chunks are content-addressed. Revalidate the stable
      // worker entry online and use the saved copy when the network is unreachable.
      const cached = await caches.match(request, {
        cacheName: ocrAssets.shellCache,
      });
      if (cached && url.pathname !== ocrAssets.worker) return cached;
      try {
        const response = await fetch(request);
        return response.ok ? response : (cached ?? response);
      } catch {
        return cached ?? Response.error();
      }
    })()
  );
});
