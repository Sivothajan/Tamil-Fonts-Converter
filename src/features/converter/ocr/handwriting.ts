import type { OcrPixels, Quad } from './types';

// Pleias reference uses grayscale ink (1-gray/255), 64-pixel height,
// replicate-border padding, width rounded to a multiple of four.
export function handwritingInput(source: OcrPixels, box: Quad) {
  const left = Math.max(0, Math.floor(Math.min(...box.map((p) => p.x))));
  const top = Math.max(0, Math.floor(Math.min(...box.map((p) => p.y))));
  const right = Math.min(
    source.width,
    Math.ceil(Math.max(...box.map((p) => p.x))) + 1
  );
  const bottom = Math.min(
    source.height,
    Math.ceil(Math.max(...box.map((p) => p.y))) + 1
  );
  const cropWidth = Math.max(1, right - left);
  const cropHeight = Math.max(1, bottom - top);
  const pad = Math.round(cropHeight * 0.09);
  const h = 64;
  const validWidth = Math.max(
    8,
    Math.min(
      4096,
      Math.round(((cropWidth + 2 * pad) * h) / (cropHeight + 2 * pad))
    )
  );
  const width = Math.ceil(validWidth / 4) * 4;
  const tensor = new Float32Array(width * h);
  const gray = (x: number, y: number) => {
    const i = (y * source.width + x) * 4;
    return (
      (source.data[i] * 0.299 +
        source.data[i + 1] * 0.587 +
        source.data[i + 2] * 0.114) /
      255
    );
  };
  for (let y = 0; y < h; y++) {
    const sy = Math.min(
      bottom - 1,
      Math.max(top, top - pad + ((y + 0.5) * (cropHeight + 2 * pad)) / h - 0.5)
    );
    const y0 = Math.floor(sy),
      y1 = Math.min(bottom - 1, y0 + 1),
      dy = sy - y0;
    for (let x = 0; x < validWidth; x++) {
      const sx = Math.min(
        right - 1,
        Math.max(
          left,
          left - pad + ((x + 0.5) * (cropWidth + 2 * pad)) / validWidth - 0.5
        )
      );
      const x0 = Math.floor(sx),
        x1 = Math.min(right - 1, x0 + 1),
        dx = sx - x0;
      const a = gray(x0, y0) * (1 - dx) + gray(x1, y0) * dx;
      const b = gray(x0, y1) * (1 - dx) + gray(x1, y1) * dx;
      tensor[y * width + x] = Math.max(
        0,
        Math.min(1, 1 - (a * (1 - dy) + b * dy))
      );
    }
  }
  return { tensor, width, validWidth };
}

export function decodeHandwritingCtc(
  data: Float32Array,
  dims: readonly number[],
  validSteps: number,
  vocabulary: readonly string[]
) {
  const [batch, steps, classes] = dims;
  if (
    batch !== 1 ||
    classes !== vocabulary.length + 2 ||
    data.length !== steps * classes ||
    !Number.isInteger(validSteps) ||
    validSteps < 0 ||
    validSteps > steps
  )
    throw new Error('Unexpected handwriting recognition output.');
  let previous = 0,
    text = '',
    total = 0;
  for (let t = 0; t < validSteps; t++) {
    const offset = t * classes;
    let best = 0;
    for (let c = 1; c < classes; c++)
      if (data[offset + c] > data[offset + best]) best = c;
    let sum = 0;
    for (let c = 0; c < classes; c++)
      sum += Math.exp(data[offset + c] - data[offset + best]);
    total += 1 / sum;
    if (best > 1 && best !== previous) text += vocabulary[best - 2];
    previous = best;
  }
  return {
    text: text.trim().normalize('NFC'),
    confidence: validSteps ? total / validSteps : 0,
  };
}

export function loadHandwritingVocabulary(data: ArrayBuffer) {
  const vocabulary: unknown = JSON.parse(
    new TextDecoder('utf-8', { fatal: true }).decode(data)
  );
  if (
    !Array.isArray(vocabulary) ||
    vocabulary.length !== 3239 ||
    !vocabulary.every(
      (entry): entry is string => typeof entry === 'string' && entry.length > 0
    )
  )
    throw new Error('Invalid handwriting vocabulary.');
  return vocabulary;
}
