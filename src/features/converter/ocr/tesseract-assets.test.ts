import { expect, test } from 'bun:test';

import {
  isTesseractAssetPath,
  tesseractAssets,
  tesseractDownloadBytes,
} from './tesseract-assets';

test('Tesseract pack has only versioned same-origin assets and exact total size', () => {
  expect(tesseractAssets.files.length).toBe(6);
  expect(tesseractDownloadBytes).toBe(33_236_832);
  expect(
    tesseractAssets.files.every((file) => isTesseractAssetPath(file.path))
  ).toBe(true);
  expect(isTesseractAssetPath('/ocr-runtime/other.js')).toBe(false);
});
