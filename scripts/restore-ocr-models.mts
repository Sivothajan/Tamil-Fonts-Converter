import { mkdir } from 'node:fs/promises';

import { matchesOcrAsset } from '@/features/converter/ocr/assets';
import { ocrAssets } from '@/features/converter/ocr/manifest';

const { dictionary, detection, recognition } = ocrAssets.files;
const assets = await Promise.all(
  [dictionary, detection, recognition].map(async (asset) => {
    const response = await fetch(asset.source);
    if (!response.ok)
      throw new Error(
        `Could not download ${asset.source}: HTTP ${response.status}`
      );
    let bytes = await response.arrayBuffer();
    if (asset === dictionary) {
      const yaml = Bun.YAML.parse(new TextDecoder().decode(bytes)) as {
        PostProcess?: { character_dict?: unknown };
      };
      const characters = yaml.PostProcess?.character_dict;
      if (!Array.isArray(characters))
        throw new Error('The upstream model dictionary is missing.');
      bytes = new TextEncoder().encode(
        `${JSON.stringify(characters, null, 2)}\n`
      ).buffer;
    }
    if (!(await matchesOcrAsset(bytes, asset)))
      throw new Error(`Checksum or size mismatch at ${asset.source}`);
    return { bytes, path: `public${asset.path}` };
  })
);
await mkdir(`public${ocrAssets.modelPath}`, { recursive: true });
await Promise.all(assets.map(({ bytes, path }) => Bun.write(path, bytes)));

const { tesseractAssets } =
  await import('../src/features/converter/ocr/tesseract-assets');
const tesseractSource =
  'https://raw.githubusercontent.com/tesseract-ocr/tessdata_best/e12c65a915945e4c28e237a9b52bc4a8f39a0cec';
await mkdir('public' + tesseractAssets.modelPath, { recursive: true });
for (const asset of tesseractAssets.files.filter((file) =>
  file.path.endsWith('.traineddata')
)) {
  const name = asset.path.split('/').at(-1)!;
  const response = await fetch(tesseractSource + '/' + name);
  if (!response.ok) throw new Error('Could not download ' + name);
  const bytes = await response.arrayBuffer();
  if (!(await matchesOcrAsset(bytes, asset)))
    throw new Error('Tesseract asset integrity check failed: ' + name);
  await Bun.write('public' + asset.path, bytes);
}
