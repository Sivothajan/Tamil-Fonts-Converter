import { expect, test } from 'bun:test';

import { ocrAssets } from './manifest';
import {
  defaultOcrModelId,
  getOcrModel,
  ocrModels,
  resolveOcrModelId,
} from './providers';

test('PaddleOCR remains the default and retains its existing cache', () => {
  expect(defaultOcrModelId).toBe('ppocr-v5-tamil');
  expect(getOcrModel(defaultOcrModelId).cache).toBe(ocrAssets.cache);
});

test('model selection ignores invalid saved models and restores known models', () => {
  expect(resolveOcrModelId('unknown')).toBe(defaultOcrModelId);
  expect(resolveOcrModelId('tamil-handwritten')).toBe('tamil-handwritten');
});

test('each registered model has distinct identity and cache', () => {
  expect(new Set(ocrModels.map((model) => model.id)).size).toBe(
    ocrModels.length
  );
  expect(new Set(ocrModels.map((model) => model.cache)).size).toBe(
    ocrModels.length
  );
});
