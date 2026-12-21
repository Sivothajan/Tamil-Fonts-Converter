const recognitionSource =
  'https://huggingface.co/PaddlePaddle/ta_PP-OCRv5_mobile_rec_onnx/resolve/0db89798af0d5218fad9ea7ace0557526e9077f1';
const detectionSource =
  'https://huggingface.co/PaddlePaddle/PP-OCRv5_mobile_det_onnx/resolve/e6f4fa85f00e168c862bc462aebca69eef9b3d3d';

const version = 'ppocr-v5-ta-1';
const runtimeVersion = '1.31.1';
const wasmFile = 'ort-wasm-simd-threaded.wasm';
export const pdfRuntimeVersion = '6.5.438';
export const pdfAssetBase = `/ocr-runtime/pdf-${pdfRuntimeVersion}/`;

export const ocrAssets = {
  version,
  cache: `tfc-ocr-models-${version}-ort-${runtimeVersion}`,
  worker: '/ocr-runtime/ocr.worker.js',
  serviceWorker: '/ocr-offline.js',
  shellCache: 'tfc-ocr-shell-v2',
  shellIndex: '/ocr-runtime/saved-shell.json',
  modelPath: `/ocr-models/${version}/`,
  runtimeVersion,
  wasmFile,
  files: {
    dictionary: {
      path: `/ocr-models/${version}/dictionary.json`,
      source: `${recognitionSource}/inference.yml`,
      license: 'Apache-2.0',
      bytes: 4293,
      sha256:
        '85c8fbb411afc7fab3ad22f4f2995b138415122ff846e26e19f776bd4ddc550e',
    },
    detection: {
      path: `/ocr-models/${version}/detection.onnx`,
      source: `${detectionSource}/inference.onnx`,
      license: 'Apache-2.0',
      bytes: 4826518,
      sha256:
        'a431985659dc921974177a95adcfbb90fd9e51989a5e04d70d0b75f597b6e61d',
    },
    recognition: {
      path: `/ocr-models/${version}/recognition.onnx`,
      source: `${recognitionSource}/inference.onnx`,
      license: 'Apache-2.0',
      bytes: 7885691,
      sha256:
        'c6d2b682d2a0ea4cb1fccdba295976f93fd439964d16cdc666cadef531accbee',
    },
    wasm: {
      path: `/ocr-runtime/${runtimeVersion}/${wasmFile}`,
      source: `https://www.npmjs.com/package/onnxruntime-web/v/${runtimeVersion}`,
      license: 'MIT',
      bytes: 14848852,
      sha256:
        '4b884c203b0fa48d057be3332c65513ff85aa3c5bddd6946acc0fab7ecda001d',
    },
  },
} as const;

export const handwritingAssets = {
  ...ocrAssets,
  version: 'pleias-hw-world-1',
  cache: 'tfc-ocr-handwriting-pleias-world-1',
  modelPath: '/ocr-models/pleias-hw-world-1/',
  files: {
    ...ocrAssets.files,
    dictionary: {
      path: '/ocr-models/pleias-hw-world-1/dictionary.json',
      source:
        'https://huggingface.co/PleIAs/Pleias-OCR-Extended/resolve/17a2c610f7c02637e6dddf279b23a0af6ad4d051/onnx/vocabs.json',
      license: 'MIT',
      bytes: 19119,
      sha256:
        'c257ad80a40f7c1cbdadf9079240d2f7c0ad2a236446eaeb12a32eea16e6390c',
    },
    recognition: {
      path: '/ocr-models/pleias-hw-world-1/recognition.onnx',
      source:
        'https://huggingface.co/PleIAs/Pleias-OCR-Extended/resolve/17a2c610f7c02637e6dddf279b23a0af6ad4d051/onnx/rec_hw_world.onnx',
      license: 'MIT',
      bytes: 24132156,
      sha256:
        'd399d4e901fe41b422e4d221ad3f3d27e6b97f8860bec6b548ec0d96b083a458',
    },
  },
} as const;

export type OcrAssetPack = {
  cache: string;
  files: Record<
    keyof typeof ocrAssets.files,
    { path: string; bytes: number; sha256: string }
  >;
};
export const handwritingDownloadBytes = Object.values(
  handwritingAssets.files
).reduce((total, file) => total + file.bytes, 0);

export const ocrDownloadBytes = Object.values(ocrAssets.files).reduce(
  (total, file) => total + file.bytes,
  0
);
