import {
  handwritingAssets,
  handwritingDownloadBytes,
  ocrAssets,
  ocrDownloadBytes,
} from './manifest';
import { tesseractAssets, tesseractDownloadBytes } from './tesseract-assets';

export const defaultOcrModelId = 'ppocr-v5-tamil';

export const ocrModels = [
  {
    id: defaultOcrModelId,
    label: 'PaddleOCR v5',
    language: 'Tamil + English',
    license: 'Apache-2.0',
    printed: true,
    handwritten: false,
    available: true,
    bytes: ocrDownloadBytes,
    cache: ocrAssets.cache,
  },
  {
    id: 'tesseract-best-tamil',
    label: 'Tesseract Best',
    language: 'Tamil + English',
    license: 'Apache-2.0',
    printed: true,
    handwritten: false,
    available: true,
    bytes: tesseractDownloadBytes,
    cache: tesseractAssets.cache,
  },
  {
    id: 'tamil-handwritten',
    label: 'Pleias Handwriting (Experimental)',
    language: 'Tamil',
    license: 'MIT',
    printed: false,
    handwritten: true,
    available: true,
    bytes: handwritingDownloadBytes,
    cache: handwritingAssets.cache,
  },
] as const;

export type OcrModelId = (typeof ocrModels)[number]['id'];

export function getOcrModel(id: OcrModelId) {
  const model = ocrModels.find((entry) => entry.id === id);
  if (!model) throw new Error('Unknown OCR model.');
  return model;
}

export function resolveOcrModelId(input: unknown): OcrModelId {
  return (
    ocrModels.find((model) => model.id === input && model.available)?.id ??
    defaultOcrModelId
  );
}
