import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

import { expect, type Page, test } from '@playwright/test';

import { convertText } from '@/features/converter/lib/convert-text';
import {
  ocrAssets,
  ocrDownloadBytes,
  pdfAssetBase,
} from '@/features/converter/ocr/manifest';
import {
  getOcrModel,
  type OcrModelId,
} from '@/features/converter/ocr/providers';
import type {
  OcrRequest,
  OcrResponse,
  OcrResult,
  Rotation,
} from '@/features/converter/ocr/types';

const path = (name: string) =>
  fileURLToPath(new URL(`./fixtures/ocr/${name}`, import.meta.url));
const mixed = 'தமிழ் Tamil 2026';

const sourceStatus = (page: Page) => page.locator('#ocr-progress-label');
const modelStatus = (page: Page) =>
  page.getByRole('region', { name: 'Offline OCR' });
const manage = (page: Page) => modelStatus(page).getByRole('button');

async function chooseModel(
  page: Page,
  name: 'OCR model' | 'Compare with',
  id: OcrModelId
) {
  const picker = page.getByRole('combobox', { name });
  await picker.click();
  const label = getOcrModel(id).label;
  const option = page.getByRole('option').filter({ hasText: label });
  await expect(option).toBeVisible();
  await option.click();
  await expect(picker).toContainText(label);
}

test('model picker uses keyboard and mobile-friendly shadcn overlays', async ({
  page,
}) => {
  for (const width of [390, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/ocr');
    const picker = page.getByRole('combobox', { name: 'OCR model' });
    await chooseModel(page, 'OCR model', 'ppocr-v5-tamil');
    await picker.focus();
    await picker.press('ArrowDown');
    await expect(page.getByRole('listbox')).toBeVisible();
    await expect(
      page.getByRole('option', { name: 'PaddleOCR v5' })
    ).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('listbox')).not.toBeVisible();
    await chooseModel(page, 'OCR model', 'tamil-handwritten');
    await manage(page).click();
    const details = page.getByRole('button', { name: 'Technical details' });
    await expect(details).toHaveAttribute('aria-expanded', 'false');
    await details.click();
    await expect(details).toHaveAttribute('aria-expanded', 'true');
    await expect(
      page.getByText('Model identifier', { exact: true })
    ).toBeVisible();
    await page.keyboard.press('Escape');
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth)
    ).toBeLessThanOrEqual(width);
  }
});

test('keeps the OCR download action width stable on retry', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.route('**/recognition.onnx', (route) => route.abort());
  await page.goto('/ocr');
  await manage(page).click();
  const download = page.getByRole('button', { name: 'Download OCR files' });
  await expect(download).toBeVisible();
  const initialWidth = (await download.boundingBox())!.width;
  await download.click();
  const retry = page.getByRole('button', { name: 'Retry download' });
  await expect(retry).toBeVisible();
  expect((await retry.boundingBox())!.width).toBe(initialWidth);
});

test('keeps OCR model details in a stable scrollable popover', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/ocr');
  await manage(page).click();
  const popup = page.locator('[data-slot="popover-content"]');
  await expect(popup).toBeVisible();
  const before = (await popup.boundingBox())!;
  await page.getByRole('button', { name: 'Technical details' }).click();
  await expect(
    page.getByText('Model identifier', { exact: true })
  ).toBeVisible();
  const after = (await popup.boundingBox())!;
  expect(after.height).toBe(before.height);
  expect(after.width).toBe(before.width);
  await expect(popup).toHaveCSS('scrollbar-width', 'thin');
});

test('gives OCR form controls an id or name on mobile', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/ocr');
  await expect(
    page.getByRole('textbox', { name: 'Extracted text' })
  ).toBeVisible();
  const missing = await page
    .locator('main input:not([type=hidden]), main textarea, main select')
    .evaluateAll((fields) =>
      fields
        .filter((field) => !field.id && !field.getAttribute('name'))
        .map((field) => field.getAttribute('aria-label') || field.tagName)
    );
  expect(missing).toEqual([]);
});
async function selectEncoding(page: Page, font: string) {
  const picker = page.getByRole('combobox', { name: 'Output encoding' });
  await picker.fill(font);
  await expect(
    page.getByRole('option', { name: font, exact: true })
  ).toBeVisible();
  await picker.press('Enter');
  await expect(picker).toHaveValue(font);
}

test('extracts mixed text and exports edits in the selected encoding locally', async ({
  page,
  context,
}) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  const requests: string[] = [];
  page.on('request', (request) =>
    requests.push(`${request.method()} ${request.url()}`)
  );
  await page.goto('/');
  await page.getByRole('link', { name: 'Tamil OCR' }).click();
  await expect(page.getByRole('heading', { name: 'Tamil OCR' })).toBeVisible();
  expect(
    requests.some((url) => url.includes('.onnx') || url.includes('.wasm'))
  ).toBe(false);
  const input = page.getByLabel('Choose an image or PDF');
  await expect(input).toBeEnabled();
  await input.setInputFiles(path('mixed.png'));
  await expect(
    page.getByRole('img', { name: 'Selected image preview' })
  ).toBeVisible();
  await page.getByRole('button', { name: 'Extract text' }).click();
  const result = page.getByRole('textbox', { name: 'Extracted text' });
  await expect(result).toHaveValue(mixed);
  expect(
    requests
      .filter((request) => request.includes(' http'))
      .every((request) => request.startsWith('GET http://localhost:3219/'))
  ).toBe(true);
  const edited = 'கி கா க Tamil 2026\n  தமிழ்';
  await result.fill(edited);
  await page.getByRole('button', { name: 'Extract text' }).click();
  await expect(page.getByText('Replace your text edits?')).toBeVisible();
  await page.getByRole('button', { name: 'Keep editing' }).click();
  await expect(result).toHaveValue(edited);
  const expected = 'fp fh f Tamil 2026\n  jkpo;';
  await selectEncoding(page, 'Bamini');
  const preview = page.getByRole('textbox', { name: 'Bamini output' });
  await expect(preview).toHaveValue(expected);
  await expect(preview).not.toBeEditable();
  await expect(preview).toHaveCSS('font-family', 'Bamini, sans-serif');
  await page.getByRole('button', { name: 'Copy', exact: true }).click();
  await expect(page.locator('#ocr-output-help')).toContainText('Copied Bamini');
  expect(
    (await page.evaluate(() => navigator.clipboard.readText())).replaceAll(
      '\r\n',
      '\n'
    )
  ).toBe(expected);
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Download text' }).click(),
  ]);
  expect(download.suggestedFilename()).toBe('tamil-ocr-bamini.txt');
  expect(await readFile((await download.path())!, 'utf8')).toBe(expected);
  for (const font of ['Tab', 'Tam', 'Tscii']) {
    await selectEncoding(page, font);
    await expect(
      page.getByRole('textbox', { name: `${font} output` })
    ).toHaveValue(convertText(edited, 'Unicode', font));
  }
  await page.getByRole('button', { name: 'Edit Unicode' }).click();
  await expect(result).toHaveValue(edited);
  await result.fill(`${edited}!?`);
  await selectEncoding(page, 'Unicode');
  await expect(result).toHaveValue(`${edited}!?`);
  await page.getByRole('button', { name: 'Restore OCR text' }).click();
  await expect(result).toHaveValue(mixed);
  await expect(page).toHaveURL(/\/ocr$/);
});

test('reopens the complete OCR page offline and reads a new image and PDF', async ({
  browserName,
  page,
  context,
}) => {
  test.setTimeout(90_000);
  await page.goto('/ocr');
  const asset = await context.request.head(ocrAssets.files.recognition.path);
  const maxAge = Number(
    asset.headers()['cache-control']?.match(/max-age=(\d+)/)?.[1]
  );
  expect(maxAge).toBeGreaterThanOrEqual(30 * 24 * 60 * 60);
  await manage(page).click();
  await page
    .getByRole('button', { name: 'Download OCR files', exact: true })
    .click();
  await expect(modelStatus(page).getByRole('status')).toHaveText(
    'Ready offline',
    { timeout: 45_000 }
  );
  await page.close();
  await context.setOffline(true);
  const offline = await context.newPage();
  await offline.setViewportSize({ width: 360, height: 780 });
  await offline.goto('/ocr');
  await expect(
    offline.getByRole('heading', { name: 'Tamil OCR' })
  ).toBeVisible();
  await expect(modelStatus(offline).getByRole('status')).toHaveText(
    'Ready offline'
  );
  if (browserName === 'chromium')
    await offline.evaluate(
      (bytes) => {
        const data = new DataTransfer();
        data.items.add(
          new File([Uint8Array.from(bytes)], 'pasted.png', {
            type: 'image/png',
          })
        );
        window.dispatchEvent(
          new ClipboardEvent('paste', { clipboardData: data })
        );
      },
      [...(await readFile(path('mixed.png')))]
    );
  else
    await offline
      .getByLabel('Choose an image or PDF')
      .setInputFiles(path('mixed.png'));
  await expect(
    offline.getByRole('img', { name: 'Selected image preview' })
  ).toBeVisible();
  await offline.getByRole('button', { name: 'Extract text' }).click();
  await expect(
    offline.getByRole('textbox', { name: 'Extracted text' })
  ).toHaveValue(mixed);
  await offline
    .getByLabel('Choose an image or PDF')
    .setInputFiles(path('scanned.pdf'));
  await expect(
    offline.getByRole('img', { name: 'Preview of PDF page 1' })
  ).toBeVisible();
  await offline.getByLabel('PDF page').selectOption('2');
  await expect(
    offline.getByRole('img', { name: 'Preview of PDF page 2' })
  ).toBeVisible();
  await offline.getByRole('button', { name: 'Extract text' }).click();
  await expect(
    offline.getByRole('textbox', { name: 'Extracted text' })
  ).toHaveValue(mixed);
  const allPages = offline.getByRole('button', { name: 'Extract all pages' });
  const [atCancellation] = await Promise.all([
    offline.evaluate(
      () =>
        new Promise<number>((resolve, reject) => {
          const observer = new MutationObserver(() => {
            const label = document.getElementById('ocr-progress-label');
            if (!label?.textContent?.includes('page 2 of 2')) return;
            const value = label
              .closest('[role="region"]')
              ?.querySelector('[role="progressbar"]')
              ?.getAttribute('aria-valuenow');
            const cancel = Array.from(
              document.querySelectorAll('main button')
            ).find((button) => button.textContent?.trim() === 'Cancel') as
              HTMLButtonElement | undefined;
            observer.disconnect();
            clearTimeout(timeout);
            if (!cancel || value === null || value === undefined) {
              reject(
                new Error('Missing PDF extraction progress or cancel button.')
              );
              return;
            }
            cancel.click();
            resolve(Number(value));
          });
          const timeout = setTimeout(() => {
            observer.disconnect();
            reject(new Error('Did not reach page 2 before cancellation.'));
          }, 15_000);
          observer.observe(document.getElementById('ocr-progress-label')!, {
            subtree: true,
            childList: true,
            characterData: true,
          });
        })
    ),
    allPages.click(),
  ]);
  expect(atCancellation).toBeGreaterThanOrEqual(0.5);
  await expect(sourceStatus(offline)).toContainText('OCR cancelled.');
  await expect(
    offline.getByRole('textbox', { name: 'Extracted text' })
  ).toHaveValue(mixed);
  await allPages.click();
  await expect(sourceStatus(offline)).toContainText(
    'Found text on 2 of 2 PDF pages.'
  );
  const combined = await offline
    .getByRole('textbox', { name: 'Extracted text' })
    .inputValue();
  const pages = combined.split('\n\n');
  expect(pages).toHaveLength(2);
  expect(pages[0]).toContain('கல்வி');
  expect(pages[1]).toBe(mixed);
  await selectEncoding(offline, 'Bamini');
  await expect(
    offline.getByRole('textbox', { name: 'Bamini output' })
  ).toHaveValue(convertText(combined, 'Unicode', 'Bamini'));
  await expect(offline.getByLabel('PDF page')).toHaveValue('2');
  expect(
    await offline.evaluate(() => document.documentElement.scrollWidth)
  ).toBeLessThanOrEqual(360);
  await offline.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  expect((await offline.getByRole('banner').boundingBox())?.y).toBe(0);
  await offline.evaluate(
    async ({ key, file }) => {
      await (await caches.open(key)).delete(file);
    },
    { key: ocrAssets.shellCache, file: pdfAssetBase + 'pdf.worker.min.mjs' }
  );
  await offline.reload();
  await expect(modelStatus(offline).getByRole('status')).toContainText(
    'page unsaved'
  );
  await manage(offline).click();
  await offline.getByText('Technical details', { exact: true }).click();
  await expect(
    offline.getByText('Tamil recognition model', { exact: true })
  ).toBeVisible();
  await offline
    .getByRole('button', { name: 'Remove downloaded models' })
    .click();
  await offline
    .getByRole('button', { name: 'Remove files', exact: true })
    .click();
  await expect(modelStatus(offline).getByRole('status')).toContainText(
    'removed'
  );
  expect(
    await offline.evaluate((key) => caches.has(key), ocrAssets.cache)
  ).toBe(false);
});

test('cancels a first download, recovers from an invalid cached model and rejects invalid input', async ({
  page,
  context,
}) => {
  const image = page.getByLabel('Choose an image or PDF');
  const browse = page.getByRole('button', { name: 'Browse files' });
  const scripts = '**/_next/static/**/*.js';
  let releaseScripts!: () => void;
  const hydrationGate = new Promise<void>((resolve) => {
    releaseScripts = resolve;
  });
  await page.route(scripts, async (route) => {
    await hydrationGate;
    await route.continue();
  });
  try {
    await page.goto('/ocr', { waitUntil: 'commit' });
    await expect(image).toBeDisabled({ timeout: 2000 });
    await expect(browse).toBeDisabled();
  } finally {
    releaseScripts();
    await page.unrouteAll({ behavior: 'wait' });
  }
  await expect(image).toBeEnabled();
  const [chooser] = await Promise.all([
    page.waitForEvent('filechooser'),
    browse.click(),
  ]);
  await chooser.setFiles({
    name: 'broken.png',
    mimeType: 'image/png',
    buffer: Buffer.from('broken'),
  });
  const alert = page.getByRole('main').getByRole('alert');
  await expect(alert).toContainText('readable JPEG');
  await context.route('**/recognition.onnx', (route) => route.abort());
  await manage(page).click();
  await page.getByRole('button', { name: 'Download OCR files' }).click();
  await expect(modelStatus(page).getByRole('status')).toContainText(
    'Could not download recognition.onnx'
  );
  await expect(manage(page)).toHaveAccessibleName('OCR model download failed');
  await context.unroute('**/recognition.onnx');
  let releaseDownload: () => void = () => {};
  const held = new Promise<void>((resolve) => {
    releaseDownload = resolve;
  });
  let signalDownload: () => void = () => {};
  const started = new Promise<void>((resolve) => {
    signalDownload = resolve;
  });
  await context.route('**/recognition.onnx', async (route) => {
    signalDownload();
    await held;
    await route.abort().catch(() => {});
  });
  await page.getByRole('button', { name: 'Retry download' }).click();
  await started;
  await expect(manage(page)).toHaveAttribute('data-model-state', 'download');
  await page.keyboard.press('Escape');
  const typed = page.getByRole('textbox', { name: 'Extracted text' });
  await typed.fill(mixed);
  await selectEncoding(page, 'Bamini');
  await expect(
    page.getByRole('textbox', { name: 'Bamini output' })
  ).toHaveValue('jkpo; Tamil 2026');
  await selectEncoding(page, 'Unicode');
  await typed.fill('');
  await image.setInputFiles(path('mixed.png'));
  await expect(
    page.getByRole('img', { name: 'Selected image preview' })
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Extract text' })
  ).toBeDisabled();
  const bytes = [...(await readFile(path('mixed.png')))];
  await page.evaluate((bytes) => {
    const data = new DataTransfer();
    data.items.add(
      new File([Uint8Array.from(bytes)], 'during-download-drop.png', {
        type: 'image/png',
      })
    );
    document.querySelector('[data-dragging]')!.dispatchEvent(
      new DragEvent('drop', {
        dataTransfer: data,
        bubbles: true,
        cancelable: true,
      })
    );
  }, bytes);
  await expect(
    page.getByText('during-download-drop.png', { exact: true })
  ).toBeVisible();
  await page.evaluate((bytes) => {
    const data = new DataTransfer();
    data.items.add(
      new File([Uint8Array.from(bytes)], 'during-download-paste.png', {
        type: 'image/png',
      })
    );
    window.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data }));
  }, bytes);
  await expect(
    page.getByText('during-download-paste.png', { exact: true })
  ).toBeVisible();
  await manage(page).click();
  await page.getByRole('button', { name: 'Cancel download' }).click();
  releaseDownload();
  await expect(modelStatus(page).getByRole('status')).toContainText(
    'Download cancelled'
  );
  await expect(manage(page)).toHaveAccessibleName('Download OCR models');
  await page.keyboard.press('Escape');
  await context.unroute('**/recognition.onnx');
  await page.evaluate(
    async ({ key, url }) => {
      const cache = await caches.open(key);
      await cache.put(url, new Response('corrupt'));
    },
    { key: ocrAssets.cache, url: ocrAssets.files.detection.path }
  );
  const downloaded = context.waitForEvent(
    'response',
    (response) => response.url().endsWith('/detection.onnx') && response.ok()
  );
  const zone = page.locator('main [data-dragging]');
  await zone.dispatchEvent('dragover', {
    dataTransfer: await page.evaluateHandle(() => new DataTransfer()),
  });
  await expect(zone).toHaveAttribute('data-dragging', 'true');
  await page.evaluate(
    (bytes) => {
      const data = new DataTransfer();
      data.items.add(
        new File([Uint8Array.from(bytes)], 'drop.png', { type: 'image/png' })
      );
      document.querySelector('#ocr-image')!.dispatchEvent(
        new DragEvent('drop', {
          dataTransfer: data,
          bubbles: true,
          cancelable: true,
        })
      );
    },
    [...(await readFile(path('mixed.png')))]
  );
  await page.getByRole('button', { name: 'Extract text' }).click();
  await downloaded;
  await expect(
    page.getByRole('textbox', { name: 'Extracted text' })
  ).toHaveValue(mixed);
  await expect(zone).toHaveAttribute('data-dragging', 'false');

  const blank = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 240;
    canvas.height = 160;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/png').split(',')[1];
  });
  await expect(image).toBeEnabled();
  await image.setInputFiles({
    name: 'blank.png',
    mimeType: 'image/png',
    buffer: Buffer.from(blank, 'base64'),
  });
  await expect(page.getByText('blank.png')).toBeVisible();
  await page.getByRole('button', { name: 'Extract text' }).click();
  await expect(sourceStatus(page)).toContainText('No text found');
  await expect(
    page.getByRole('textbox', { name: 'Extracted text' })
  ).toHaveValue(mixed);
});

test('does not paint the footer while the server loading shell is showing', async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 900 });
  await page.route('**/ocr', async (route) => {
    const response = await route.fetch();
    const html = await response.text();
    const end = html.indexOf('</footer>');
    expect(end).toBeGreaterThan(0);
    const shell = html
      .slice(0, end + '</footer>'.length)
      .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '');
    await route.fulfill({ response, body: shell + '</body></html>' });
  });
  await page.goto('/ocr');
  await expect(page.locator('main[aria-busy="true"]')).toBeVisible();
  await expect(
    page.getByRole('contentinfo', { includeHidden: true })
  ).toBeHidden();
  await page.unroute('**/ocr');
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Tamil OCR' })).toBeVisible();
  await expect(page.getByRole('contentinfo')).toBeVisible();
});
test('keeps the workspace stable and fits shorter desktop viewports', async ({
  page,
  browserName,
}, testInfo) => {
  test.skip(
    browserName !== 'chromium',
    'Chromium supplies layout-shift entries'
  );
  await page.addInitScript(() => {
    const shifts: { value: number; time: number; sources: string[] }[] = [];
    Object.assign(window, { ocrLayoutShifts: shifts });
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        const shift = entry as PerformanceEntry & {
          value: number;
          hadRecentInput: boolean;
          sources: {
            node: Node | null;
            previousRect: DOMRectReadOnly;
            currentRect: DOMRectReadOnly;
          }[];
        };
        if (!shift.hadRecentInput) {
          shifts.push({
            value: shift.value,
            time: shift.startTime,
            sources: shift.sources.map(({ node, previousRect, currentRect }) =>
              node instanceof HTMLElement
                ? node.id ||
                  node.dataset.slot ||
                  `${node.tagName}: ${node.textContent?.slice(0, 70)} ${JSON.stringify({ previousRect, currentRect, scrollY, main: document.querySelector('main')?.getBoundingClientRect(), footer: document.querySelector('footer')?.getBoundingClientRect() })}`
                : (node?.nodeName ?? '')
            ),
          });
        }
      }
    }).observe({ type: 'layout-shift', buffered: true });
  });
  const panels = page.getByRole('region', {
    name: /^(Source|Extracted text)$/,
  });
  const result = page.getByRole('textbox', { name: 'Extracted text' });
  const readLayout = () =>
    panels.evaluateAll((regions) =>
      [
        ...regions,
        ...document.querySelectorAll(
          'main > section, main [data-slot="card-footer"], footer'
        ),
      ].map((item) => {
        const { x, y, width, height } = item.getBoundingClientRect();
        return [x, y + scrollY, width, height];
      })
    );
  const report: {
    width: number;
    height: number;
    panelHeight: number;
    layoutShift: number;
  }[] = [];
  for (const [width, height] of [
    [375, 900],
    [768, 900],
    [1024, 900],
    [1440, 900],
    [1536, 792],
    [1920, 768],
  ]) {
    await page.setViewportSize({ width, height });
    await page.goto('/ocr');
    await page.evaluate(() => document.fonts.ready);
    const browse = page.getByRole('button', { name: 'Browse files' });
    await expect(browse).toBeEnabled();
    await page.keyboard.press('Tab');
    await browse.focus();
    await expect(browse).toBeFocused();
    expect(
      await browse.evaluate((button) => button.matches(':focus-visible'))
    ).toBe(true);
    const chooser = page.waitForEvent('filechooser');
    await page.keyboard.press('Enter');
    const layout = await readLayout();
    const manageRect = (await manage(page).boundingBox())!;
    expect(manageRect.x + manageRect.width).toBe(layout[1][0] + layout[1][2]);
    expect(manageRect.height).toBe(44);
    const outputHeading = await page
      .getByRole('heading', { name: 'Extracted text' })
      .boundingBox();
    const encodingLabel = await page
      .locator('label[for="ocr-output-encoding"]')
      .boundingBox();
    expect(encodingLabel!.y).toBeGreaterThanOrEqual(
      outputHeading!.y + outputHeading!.height
    );
    expect(layout[0][2]).toBe(layout[1][2]);
    expect(layout[0][3]).toBe(layout[1][3]);
    await (await chooser).setFiles(path('scanned.pdf'));
    await expect(
      page.getByRole('img', { name: 'Preview of PDF page 1' })
    ).toBeVisible();
    await expect.poll(readLayout).toEqual(layout);
    await result.fill('தமிழ் Tamil\n'.repeat(1000));
    await selectEncoding(page, 'Bamini');
    await expect(
      page.getByRole('textbox', { name: 'Bamini output' })
    ).toBeVisible();
    await expect.poll(readLayout).toEqual(layout);
    await page.keyboard.press('Tab');
    await manage(page).focus();
    await expect(page.getByRole('tooltip')).toHaveText('Download OCR models');
    await manage(page).press('Enter');
    await expect(
      page.getByRole('dialog', { name: 'OCR models' })
    ).toBeVisible();
    await expect(page.getByRole('dialog', { name: 'OCR models' })).toHaveCSS(
      'opacity',
      '1'
    );
    await expect(page.getByRole('dialog', { name: 'OCR models' })).toHaveCSS(
      'background-color',
      'rgb(255, 255, 255)'
    );
    await expect(manage(page)).toHaveAccessibleName('Download OCR models');
    await expect(manage(page)).toHaveText('');
    await expect(
      page.getByRole('region', { name: 'Source' }).getByRole('progressbar')
    ).toHaveCount(0);
    await expect.poll(readLayout).toEqual(layout);
    await page.keyboard.press('Escape');
    await expect(manage(page)).toBeFocused();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth)
    ).toBeLessThanOrEqual(width);
    if (width >= 768) {
      expect(
        await page.evaluate(() => document.documentElement.scrollHeight)
      ).toBe(height);
    }
    const shifts = await page.evaluate(
      () =>
        (window as Window & { ocrLayoutShifts?: { value: number }[] })
          .ocrLayoutShifts ?? []
    );
    const layoutShift = shifts.reduce((total, shift) => total + shift.value, 0);
    expect(layoutShift, `${width}px: ${JSON.stringify(shifts)}`).toBeLessThan(
      0.01
    );
    report.push({ width, height, panelHeight: layout[0][3], layoutShift });
  }
  await testInfo.attach('workspace-layout', {
    contentType: 'application/json',
    body: JSON.stringify(report),
  });
});

test('reports aggregate progress during a throttled model download', async ({
  page,
  context,
  browserName,
}) => {
  test.skip(browserName !== 'chromium', 'Uses Chromium network throttling');
  const session = await context.newCDPSession(page);
  await session.send('Network.enable');
  await session.send('Network.emulateNetworkConditions', {
    offline: false,
    latency: 100,
    downloadThroughput: 2 * 1024 ** 2,
    uploadThroughput: -1,
  });
  await page.goto('/ocr');
  const trigger = manage(page);
  const initial = await trigger.boundingBox();
  await trigger.click();
  const popup = page.getByRole('dialog', { name: 'OCR models' });
  await expect(
    popup.getByRole('button', { name: 'Download OCR files' })
  ).toBeVisible();
  await expect(trigger).toHaveAttribute('data-model-state', 'not-downloaded');
  await popup.getByRole('button', { name: 'Download OCR files' }).click();
  const progress = page.getByRole('progressbar', { name: 'OCR file setup' });
  await expect
    .poll(
      async () => {
        if (!(await progress.count())) return 0;
        return Number(await progress.getAttribute('aria-valuenow'));
      },
      { timeout: 20_000 }
    )
    .toBeGreaterThan(0);
  await expect(progress).toHaveAttribute('aria-valuemax', '100');
  await expect.poll(() => trigger.boundingBox()).toEqual(initial);
  await expect(
    trigger.locator('[data-model-ring="determinate"]')
  ).toBeVisible();
  await expect(
    popup.getByRole('progressbar', { name: 'OCR download details' })
  ).toBeVisible();
  await expect(popup.getByText(/\/ .* · \d+%/)).toBeVisible();
  const beforeDismissal = Number(await progress.getAttribute('aria-valuenow'));
  await page.keyboard.press('Escape');
  await expect(popup).toBeHidden();
  const recognizerStart = Math.floor(
    (100 *
      (ocrAssets.files.dictionary.bytes + ocrAssets.files.detection.bytes)) /
      ocrDownloadBytes
  );
  await expect
    .poll(
      async () => {
        if (!(await progress.count())) return 0;
        return Number(await progress.getAttribute('aria-valuenow'));
      },
      { timeout: 25_000 }
    )
    .toBeGreaterThan(Math.max(recognizerStart, beforeDismissal));
  await manage(page).click();
  await expect(popup.getByText(/\/ .* · \d+%/)).toBeVisible();
  await expect.poll(() => trigger.boundingBox()).toEqual(initial);
  await page.keyboard.press('Escape');
  await expect(modelStatus(page).getByRole('status')).toHaveText(
    'Ready offline',
    { timeout: 40_000 }
  );
  await expect(trigger).toHaveAccessibleName('OCR ready offline');
  await expect.poll(() => trigger.boundingBox()).toEqual(initial);
});

function distance(expected: string[], actual: string[]) {
  let previous = actual.map((_, index) => index + 1);
  previous.unshift(0);
  for (const [row, source] of expected.entries()) {
    const next = [row + 1];
    for (const [column, target] of actual.entries()) {
      next.push(
        Math.min(
          previous[column + 1] + 1,
          next[column] + 1,
          previous[column] + Number(source !== target)
        )
      );
    }
    previous = next;
  }
  return previous[actual.length];
}

const fixtures: {
  name: string;
  expected: string;
  kind: 'Tamil' | 'Mixed';
  rotation?: 90;
}[] = [
  { name: 'mixed.png', expected: mixed, kind: 'Mixed' },
  {
    name: 'tamil.jpg',
    expected: 'தமிழ் மொழி\nகல்வி அறிவை வளர்க்கும்',
    kind: 'Tamil',
  },
  { name: 'bamini.png', expected: 'வணக்கம் தமிழ்', kind: 'Tamil' },
  {
    name: 'columns.webp',
    expected: 'தமிழ் மொழி\nயாழ்ப்பாணம்\nஇலங்கை\nதிருகோணமலை',
    kind: 'Tamil',
  },
  {
    name: 'symbols.png',
    expected: 'அ ஆ இ க் ங் ஞ் ஷ் ஜ் ஸ் ஹ்\n௧௨௩ 123 தமிழ், மொழி!',
    kind: 'Tamil',
  },
  { name: 'rotation.jpg', expected: mixed, kind: 'Mixed', rotation: 90 },
  {
    name: 'kural-book.jpg',
    expected:
      'அறத்துப்பால்\n1. கடவுள் வாழ்த்து\n2. வான் சிறப்பு\n3. நீத்தார் பெருமை\n4. அறன் வலியுறுத்தல்\n5. இல் வாழ்க்கை\n6. வாழ்க்கைத் துணைநலம்\n7. மக்கட் பேறு',
    kind: 'Tamil',
  },
  {
    name: 'virakesari.jpg',
    expected: 'வீரகேசரி\nVIRAKESARI A NATIONALIST TAMIL DAILY.',
    kind: 'Mixed',
  },
];

test('benchmarks the real model on redistributable Tamil fixtures', async ({
  page,
}, testInfo) => {
  await page.goto('/ocr');
  const files = await Promise.all(
    fixtures.map(
      async ({
        name,
        rotation,
      }): Promise<{ bytes: number[]; rotation: Rotation }> => ({
        bytes: [...(await readFile(path(name)))],
        rotation: rotation ?? 0,
      })
    )
  );
  const samples = await page.evaluate(
    async ({ files, url }) => {
      const worker = new Worker(url, { type: 'module' });
      const call = (request: OcrRequest) =>
        new Promise<OcrResponse>((resolve, reject) => {
          worker.onmessage = ({ data }: MessageEvent<OcrResponse>) => {
            if (data.type === 'error') reject(new Error(data.message));
            else if (data.type !== 'progress') resolve(data);
          };
          worker.onerror = () =>
            reject(new Error('Benchmark OCR worker failed to load.'));
          worker.postMessage(request);
        });
      try {
        const ready = await call({ action: 'initialize', provider: 'wasm' });
        if (ready.type !== 'ready')
          throw new Error('Unexpected benchmark response.');
        const results: OcrResult[] = [];
        for (const { bytes, rotation } of files) {
          const response = await call({
            action: 'recognize',
            image: new Blob([Uint8Array.from(bytes)]),
            rotation,
          });
          if (response.type !== 'result')
            throw new Error('Unexpected benchmark response.');
          results.push(response.result);
        }
        return { initializationMs: ready.initializationMs, results };
      } finally {
        worker.terminate();
      }
    },
    { files, url: ocrAssets.worker }
  );
  const err = (
    expected: string,
    actual: string,
    tokenize: (value: string) => string[]
  ) => {
    const tokens = tokenize(expected.normalize('NFC'));
    return distance(tokens, tokenize(actual.normalize('NFC'))) / tokens.length;
  };
  const results = fixtures.map(({ name, expected, kind }, index) => {
    const { text, durationMs, regions } = samples.results[index];
    return {
      name,
      kind,
      text,
      expected,
      durationMs,
      regions: regions.length,
      cer: err(expected, text, (value) => [...value.replace(/\s+/g, ' ')]),
      wer: err(expected, text, (value) => value.split(/\s+/u)),
      exact: expected.normalize('NFC') === text.normalize('NFC'),
    };
  });
  const summary = (group: typeof results) => {
    const counts = group.reduce(
      (totals, { expected, cer, wer, exact }) => {
        const characters = [...expected.normalize('NFC').replace(/\s+/g, ' ')]
          .length;
        const words = expected.normalize('NFC').split(/\s+/u).length;
        return {
          characters: totals.characters + characters,
          words: totals.words + words,
          charErrors: totals.charErrors + Math.round(cer * characters),
          wordErrors: totals.wordErrors + Math.round(wer * words),
          exact: totals.exact + Number(exact),
        };
      },
      { characters: 0, words: 0, charErrors: 0, wordErrors: 0, exact: 0 }
    );
    return {
      samples: group.length,
      cer: counts.charErrors / counts.characters,
      wer: counts.wordErrors / counts.words,
      exact: counts.exact,
    };
  };
  const report = {
    initializationMs: samples.initializationMs,
    total: summary(results),
    tamil: summary(results.filter(({ kind }) => kind === 'Tamil')),
    mixed: summary(results.filter(({ kind }) => kind === 'Mixed')),
    results,
  };
  process.stdout.write(`${JSON.stringify(report)}\n`);
  await testInfo.attach('ocr-benchmark', {
    contentType: 'application/json',
    body: JSON.stringify(report, null, 2),
  });
  expect(results[0].text).toBe(mixed);
  expect(results.every(({ regions }) => regions > 0)).toBe(true);
  expect(
    results.filter(({ kind }) => kind === 'Tamil').some(({ cer }) => cer < 0.2)
  ).toBe(true);
});

test('Tesseract can install, extract Tamil locally, and reopen offline independently', async ({
  page,
  context,
}) => {
  test.setTimeout(120_000);
  await page.goto('/ocr');
  await chooseModel(page, 'OCR model', 'tesseract-best-tamil');
  await expect(manage(page)).toHaveAccessibleName('Download OCR models');
  await page
    .getByLabel('Choose an image or PDF')
    .setInputFiles(path('mixed.png'));
  await expect(
    page.getByRole('button', { name: 'Extract text' })
  ).toBeDisabled();
  await manage(page).click();
  await page
    .getByRole('button', { name: 'Download OCR files', exact: true })
    .click();
  await expect(modelStatus(page).getByRole('status')).toHaveText(
    'Ready offline',
    { timeout: 55_000 }
  );
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Extract text' }).click();
  await expect(
    page.getByRole('textbox', { name: 'Extracted text' })
  ).toHaveValue(/தமிழ்\u200c? Tamil 2026/, { timeout: 30_000 });
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole('combobox', { name: 'OCR model' })).toContainText(
    getOcrModel('tesseract-best-tamil').label
  );
  await expect(modelStatus(page).getByRole('status')).toHaveText(
    'Ready offline'
  );
  await page
    .getByLabel('Choose an image or PDF')
    .setInputFiles(path('mixed.png'));
  await page.getByRole('button', { name: 'Extract text' }).click();
  await expect(
    page.getByRole('textbox', { name: 'Extracted text' })
  ).toHaveValue(/தமிழ்\u200c? Tamil 2026/, { timeout: 30_000 });
});

test('experimental handwriting recognizes the publisher sample locally', async ({
  page,
  context,
}) => {
  const sample = process.env.TFC_HANDWRITING_SAMPLE;
  test.skip(
    !sample,
    'Supply the locally downloaded publisher sample; not redistributed with fixtures.'
  );
  test.setTimeout(120_000);
  await page.goto('/ocr');
  await chooseModel(page, 'OCR model', 'tamil-handwritten');
  await manage(page).click();
  await page
    .getByRole('button', { name: 'Download OCR files', exact: true })
    .click();
  await expect(modelStatus(page).getByRole('status')).toHaveText(
    'Ready offline',
    { timeout: 55_000 }
  );
  await page.keyboard.press('Escape');
  await page.getByLabel('Choose an image or PDF').setInputFiles(sample!);
  await page.getByRole('button', { name: 'Extract text' }).click();
  await expect(
    page.getByRole('textbox', { name: 'Extracted text' })
  ).toHaveValue('செகுவேரா', { timeout: 30_000 });
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole('combobox', { name: 'OCR model' })).toContainText(
    getOcrModel('tamil-handwritten').label
  );
  await page.getByLabel('Choose an image or PDF').setInputFiles(sample!);
  await page.getByRole('button', { name: 'Extract text' }).click();
  await expect(
    page.getByRole('textbox', { name: 'Extracted text' })
  ).toHaveValue('செகுவேரா', { timeout: 30_000 });
});

test('comparison of installed models preserves existing edits until selected', async ({
  page,
}) => {
  test.setTimeout(120_000);
  await page.goto('/ocr');
  await manage(page).click();
  await page
    .getByRole('button', { name: 'Download OCR files', exact: true })
    .click();
  await expect(modelStatus(page).getByRole('status')).toHaveText(
    'Ready offline',
    { timeout: 50_000 }
  );
  await page.keyboard.press('Escape');
  await chooseModel(page, 'OCR model', 'tesseract-best-tamil');
  await manage(page).click();
  await page
    .getByRole('button', { name: 'Download OCR files', exact: true })
    .click();
  await expect(modelStatus(page).getByRole('status')).toHaveText(
    'Ready offline',
    { timeout: 50_000 }
  );
  await page.keyboard.press('Escape');
  await page
    .getByLabel('Choose an image or PDF')
    .setInputFiles(path('mixed.png'));
  const output = page.getByRole('textbox', { name: 'Extracted text' });
  await output.fill('Keep my edits');
  await page
    .getByRole('button', { name: 'Compare models', exact: true })
    .click();
  await chooseModel(page, 'Compare with', 'ppocr-v5-tamil');
  await page.getByRole('button', { name: 'Run comparison' }).click();
  await expect(
    page.getByRole('textbox', { name: 'PaddleOCR v5 comparison' })
  ).toHaveValue(mixed, { timeout: 30_000 });
  await expect(output).toHaveValue('Keep my edits');
  await page.getByRole('button', { name: 'Use PaddleOCR v5 result' }).click();
  await expect(output).toHaveValue(mixed);
  await manage(page).click();
  await page.getByRole('button', { name: 'Remove downloaded models' }).click();
  await page.getByRole('button', { name: 'Remove files' }).click();
  await expect(modelStatus(page).getByRole('status')).toContainText(
    'Downloaded models removed.'
  );
  await chooseModel(page, 'OCR model', 'ppocr-v5-tamil');
  await expect(modelStatus(page).getByRole('status')).toHaveText(
    'Ready offline'
  );
  await expect(output).toHaveValue(mixed);
});

test('benchmarks Tesseract against the same manually transcribed printed fixtures', async ({
  page,
}, testInfo) => {
  test.setTimeout(180_000);
  await page.goto('/ocr');
  await chooseModel(page, 'OCR model', 'tesseract-best-tamil');
  await manage(page).click();
  const setupStarted = Date.now();
  await page
    .getByRole('button', { name: 'Download OCR files', exact: true })
    .click();
  await expect(modelStatus(page).getByRole('status')).toHaveText(
    'Ready offline',
    { timeout: 60_000 }
  );
  const setupMs = Date.now() - setupStarted;
  await page.keyboard.press('Escape');
  const samples: {
    name: string;
    kind: string;
    text: string;
    expected: string;
    elapsedMs: number;
    characters: number;
    charErrors: number;
    words: number;
    wordErrors: number;
    exact: boolean;
  }[] = [];
  for (const fixture of fixtures) {
    await page
      .getByLabel('Choose an image or PDF')
      .setInputFiles(path(fixture.name));
    await expect(
      page.getByRole('img', { name: 'Selected image preview' })
    ).toBeVisible();
    if (fixture.rotation)
      await page.getByRole('button', { name: /Rotate 90/ }).click();
    const start = Date.now();
    await page.getByRole('button', { name: 'Extract text' }).click();
    await expect(sourceStatus(page)).toHaveText(
      /Read \d+ text regions?|No text found/,
      { timeout: 30_000 }
    );
    const status = await sourceStatus(page).textContent();
    const actual = status?.includes('No text found')
      ? ''
      : await page
          .getByRole('textbox', { name: 'Extracted text' })
          .inputValue();
    const chars = (s: string) => [
      ...s.normalize('NFC').replace(/\s+/g, ' ').trim(),
    ];
    const words = (s: string) => s.trim().split(/\s+/).filter(Boolean);
    const expectedChars = chars(fixture.expected),
      expectedWords = words(fixture.expected);
    samples.push({
      name: fixture.name,
      kind: fixture.kind,
      text: actual,
      expected: fixture.expected,
      elapsedMs: Date.now() - start,
      characters: expectedChars.length,
      charErrors: distance(expectedChars, chars(actual)),
      words: expectedWords.length,
      wordErrors: distance(expectedWords, words(actual)),
      exact: actual === fixture.expected,
    });
  }
  const summary = (rows: typeof samples) => ({
    cer:
      rows.reduce((n, row) => n + row.charErrors, 0) /
      rows.reduce((n, row) => n + row.characters, 0),
    wer:
      rows.reduce((n, row) => n + row.wordErrors, 0) /
      rows.reduce((n, row) => n + row.words, 0),
    exact: rows.filter((row) => row.exact).length,
    count: rows.length,
  });
  const report = {
    setupMs,
    total: summary(samples),
    tamil: summary(samples.filter((s) => s.kind === 'Tamil')),
    mixed: summary(samples.filter((s) => s.kind === 'Mixed')),
    samples,
  };
  process.stdout.write(JSON.stringify(report) + '\n');
  await testInfo.attach('tesseract-benchmark', {
    contentType: 'application/json',
    body: JSON.stringify(report, null, 2),
  });
  expect(samples.some((sample) => sample.text.includes('Tamil 2026'))).toBe(
    true
  );
});
