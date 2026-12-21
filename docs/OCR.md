# Tamil OCR

Open `/ocr` from the header or search for **Tamil OCR**. Choose or drop a JPEG,
PNG, WebP, or PDF, or paste an image from the clipboard. For a PDF, select the page
you want to read, or select **Extract all pages**. All-pages extraction renders
and reads one page at a time, then combines the text in document order with a
blank line between pages that contain text. The progress indicator shows the
current page. Cancelling keeps the previous result. A manual rotation applies
to the previewed page, including during all-pages extraction.
Review the editable Unicode result before copying or downloading it. Use
**Output encoding** to convert the current text in place. **Edit Unicode**
returns to the editable source while a legacy encoding is selected, and
**Restore OCR text** restores the last successful extraction. Copy and download
use the selected encoding's actual mapped characters. The download is a UTF-8
text file, like the Unicode download. A matching installed legacy font can
display the mapped characters as Tamil. OCR reads the visible glyphs in a
rendered Bamini scan and returns Unicode.

## Offline use

The initial setup needs an internet connection. The model pack and WebAssembly
come from the app origin. When the tool says **Ready offline**, the saved OCR
page can reopen offline in that browser profile, including its image and PDF
workflows. The production build uses a service worker scoped to `/ocr`. The
Next.js development server supports inference with local model storage, while
offline page navigation is available in the production build.
Open the download icon beside **Tamil OCR**, then select **Download OCR files**
to save the complete page and PDF reader. The popover also shows progress and
technical details and provides cancellation and removal. Downloads continue
with the popover closed.
Extracting text also saves any models it needs. Model and WASM progress uses
decoded bytes and credits already verified cached files. The page and PDF
reader use a separate setup stage without a percentage. Editing, encoding
conversion, copy, and download are available offline from the OCR page.
Legacy font previews use fonts already available in the browser.

| Download                                        |            Uncompressed size |
| ----------------------------------------------- | ---------------------------: |
| PP-OCRv5 mobile detector                        |              4,826,518 bytes |
| PP-OCRv5 Tamil recognizer                       |              7,885,691 bytes |
| Character dictionary                            |                  4,293 bytes |
| ONNX Runtime Web single-threaded WASM execution |             14,848,852 bytes |
| Total model pack and WASM                       | 27,565,354 bytes (26.29 MiB) |
| Offline PDF.js files                            |   5,356,268 bytes (5.11 MiB) |

Setup also saves the OCR page and its frontend assets. Actual bytes transferred
depend on the server’s compression and the browser’s HTTP cache. Cache Storage
entries have no expiry set by the app and remain reusable beyond one month.
Versioned model and runtime URLs also have a one-year immutable HTTP cache
policy. The app requests persistent browser storage during initial setup.
Browsers can decline persistence or evict site data, and clearing site data
removes the cache. A corrupt or incomplete model download is fetched again and
verified by byte count and SHA-256. **Remove downloaded models** clears the
saved model weights, dictionary, and ONNX WASM. The cached page and PDF reader
remain available for the next setup.

## Models and browser runtime

- [PaddlePaddle Tamil recognition ONNX](https://huggingface.co/PaddlePaddle/ta_PP-OCRv5_mobile_rec_onnx/tree/0db89798af0d5218fad9ea7ace0557526e9077f1)
  (Tamil and English, Apache-2.0). The dictionary is extracted in order from that
  release’s `inference.yml`. CTC class 0 is blank and the final class is space.
- [PaddlePaddle mobile detection ONNX](https://huggingface.co/PaddlePaddle/PP-OCRv5_mobile_det_onnx/tree/e6f4fa85f00e168c862bc462aebca69eef9b3d3d)
  (Apache-2.0). Both ONNX files are official releases and use their original
  weights. PP-OCRv6’s recognition language list excludes Tamil.
  [Supported languages](https://www.paddleocr.ai/main/en/version3.x/pipeline_usage/OCR.html)
- [ONNX Runtime Web 1.31.1](https://github.com/microsoft/onnxruntime/tree/v1.31.1)
  (MIT and bundled third-party notices) runs both models in a dedicated browser
  worker using single-threaded WASM with SIMD. Sessions are reused until the
  worker is cancelled, the user removes the models, or the OCR tool closes.
- [Clipper2 TypeScript](https://github.com/countertype/clipper2-ts) (BSL-1.0)
  offsets detector polygons. See the [model and runtime notices](../public/ocr-models/ppocr-v5-ta-1/NOTICE.md).
- [PDF.js 6.5.438](https://github.com/mozilla/pdf.js/releases/tag/v6.5.438)
  (Apache-2.0) parses PDFs in its worker and renders one page at a time. Its
  package carries notices for character maps, fonts, decoders, and color profiles.
  The build copies those notices with the same-origin PDF runtime files.

The recognizer uses the shipped 48-pixel input height, BGR channel order,
dynamic widths, zero padding, and greedy CTC decoding. Detection uses the
shipped resize settings, channel normalization, DB thresholds, and polygon
expansion factor. The browser uses canvas sampling and a TypeScript
connected-component implementation for DB contours and scoring. OpenCV contour
traversal, raster rounding, and resize results can differ. The app applies NFC
and does not perform language-model or spelling correction. See the official
[detector](https://github.com/PaddlePaddle/PaddleX/blob/release/3.7/paddlex/inference/models/text_detection/processors.py)
and [recognizer](https://github.com/PaddlePaddle/PaddleX/blob/release/3.7/paddlex/inference/models/text_recognition/processors.py)
reference implementations.

Use an up-to-date browser with SIMD WebAssembly, module workers, Canvas,
Cache Storage, and Service Workers on HTTPS or localhost. Browsers without
OffscreenCanvas in workers decode and draw the image on the page, then transfer
its pixels to the inference worker. Files are limited to
20 MiB. Images can be up to 16 megapixels and 8192 pixels on either side. PDFs
can contain up to 500 pages and are processed one page at a time. Encrypted PDFs,
handwriting, and multi-file batches are outside the supported workflow. Low
resolution, complex layouts, noisy scans, Tamil numerals, and stylized lettering
may need manual review.

Offline reopening, image extraction, and scanned PDF page extraction passed in
Chromium, Firefox, and Playwright WebKit on Windows at a 360-pixel viewport.
The Windows WebKit run exercised the canvas fallback. Physical mobile devices
and Safari on Apple hardware remain unverified.

## Development and model updates

```sh
bun install --frozen-lockfile
bun --bun run --sequential lint format:check typecheck test knip build
bun --bun run playwright install chromium
bun --bun run test:ocr:browser
```

For the cross-browser offline check, install Chromium, Firefox, and WebKit with
Playwright, then run `bun --bun run playwright test --browser all --grep reopens`.

The build copies versioned browser runtimes and bundles the two OCR workers
into ignored files under `public/`. The checked-in weights can be recreated with
`bun --bun run ocr:restore`. This downloads the pinned official ONNX exports and
derives the JSON dictionary from the matching official config. The local script
verifies every file before writing it. Python is unnecessary for model preparation
and browser operation.

To update a model, review the publisher’s licensing, ONNX export, and inference
configuration. Update the immutable revision URLs, model pack version, byte
counts, and SHA-256 values in [the manifest](../src/features/converter/ocr/manifest.ts).
Update the runtime version and checksums when its dependency changes. Restore
the assets and run the real-model tests on the new pack before shipping it.

## Benchmark fixtures

The Playwright run attaches a JSON report. Character error rate uses NFC
Unicode code points with whitespace collapsed, word error rate uses
whitespace-separated tokens, and exact match compares the NFC output including
spaces and line breaks. Reported latency includes image decoding, detection,
cropping, recognition, and assembly. Session initialization is timed separately
after reading and verifying the model files. These small fixtures cover specific
cases and do not establish general Tamil OCR accuracy.

### Chromium results

Chromium 159.0.8154.6 on Windows, using an AMD Ryzen 7 7445HS and one WASM
thread. CER and WER below are pooled by character and word counts.

| Fixture group                 |   CER |   WER | Exact matches |
| ----------------------------- | ----: | ----: | ------------: |
| Tamil only, 5 fixtures        |  5.8% | 33.3% |           0/5 |
| Tamil and English, 3 fixtures | 25.6% | 33.3% |           2/3 |
| All 8 fixtures                | 10.2% | 33.3% |           2/8 |

The clean mixed example and its rotated JPEG both returned
`தமிழ் Tamil 2026` exactly. The Bamini example returned `வணக்கம்தமிழ்`, missing a
space. The printed book crop had 3.5% CER, and the low-resolution Sri Lankan
newspaper masthead had 43.5% CER. The numerals and Grantha stress case had 17.0%
CER, with errors in Tamil numerals, punctuation, and pulli marks.

On that run, session initialization took 463 ms after the files were verified.
Inference ranged from 237 ms to 2.05 s, with a 390 ms median. In a separate cold
localhost run, fetching, verifying, and initializing took 1.40 s. The sum of
Chromium renderer working sets was 76 MiB before OCR initialization and 418 MiB
after reading the book crop with the worker still open. This Windows working-set
measurement includes the page and browser renderer overhead.

The official PaddleOCR 3.8.0 pipeline using ONNX Runtime 1.32.0 and the same
official weights also read the clean mixed fixture exactly and omitted the same
Bamini space. It likewise made errors on the numerals and the newspaper masthead.
It split some lines differently and traversed the column fixture by rows.
The browser used a shared vertical gutter to read each column in turn.

- Original synthetic fixtures use Latha and rendered Bamini text, including a
  mixed line, a rotated JPEG, a low-resolution two-column WebP, Tamil and Arabic
  numerals, Grantha letters, and pulli marks. The scanned PDF contains two pages
  made from these raster fixtures. No font binaries are included with the tests.
- `kural-book.jpg` crops the table of contents on PDF page 6 of a Tamil Virtual
  Academy edition of Thirukkural released under CC0.
  [Source PDF and license](https://commons.wikimedia.org/wiki/File:திருக்குறள்,_மூலம்.pdf)
- `virakesari.jpg` crops the masthead of the 1930 front page of the Sri Lankan
  newspaper Virakesari. Wikimedia Commons marks the original public domain in
  Sri Lanka, and works published in 1930 have entered the US public domain.
  The transcript covers the prominent Tamil and English titles.
  [Original scan](<https://commons.wikimedia.org/wiki/File:First_page_of_Virakesari_(06.08.1930).png>)
  [US term reference](https://cspd.law.duke.edu/publicdomainday/2026)

## Additional local model: Tesseract Best

The model selector also offers Tesseract Best (Tamil + English). It is independent from PaddleOCR, disabled for extraction until explicitly downloaded, and runs locally using Tesseract.js 7.0.0. The pinned language weights come from https://github.com/tesseract-ocr/tessdata_best/tree/e12c65a915945e4c28e237a9b52bc4a8f39a0cec (Apache-2.0). The complete verified pack is 33,236,832 bytes including both language weights and runtime variants. Runtime uses the plain LSTM WASM core because the relaxed-SIMD core aborted with the Best floating-point weights in Chromium. All assets use same-origin paths and an independent cache; removing Tesseract does not remove PaddleOCR.

A Chromium real-model test extracted the mixed fixture as `தமிழ்\u200c Tamil 2026` (one extra ZWNJ versus the manual reference), and reopened/extracted the fixture while offline. This is not a generalized accuracy claim or evidence of handwriting support.

## Experimental handwritten Tamil model

The selectable Pleias Handwriting provider uses the MIT-licensed 5.97M-parameter world-script handwriting specialist (https://huggingface.co/PleIAs/Pleias-OCR-Extended/tree/17a2c610f7c02637e6dddf279b23a0af6ad4d051), unmodified 24,132,156-byte ONNX weights and a 28,838-byte vocabulary. It reuses the PaddleOCR detector and WASM but has an independent cache so removing either provider leaves the other intact. The browser downloads its pack only when explicitly requested. It uses 64-pixel grayscale ink tensors, stride-4 width padding and the publisher's two-reserved-class greedy CTC rule, with browser crop/resize differences. It is a manual experimental option, not the upstream full handwriting segmentation/router. A wide crop fallback handles an undetected single line; complex, curved or multi-column handwriting is unverified.

On the public publisher example at https://huggingface.co/sabaridsnfuji/Tamil_Offline_Handwritten_OCR/resolve/d6a072c/samples/72.jpg, the handwritten word was visually verified as செகுவேரா. The local ONNX probe and Chromium browser test both transcribed it exactly, including after offline reload. This single-word check is not enough to claim general accuracy. The sample is not redistributed; to repeat the browser test supply its local path through TFC_HANDWRITING_SAMPLE and run the test matching experimental handwriting. Larger Tamil ViT/RoBERTa and Meenakshi TrOCR weights were not integrated: the former lacks reliable handwriting evaluation and both need word cropping and ONNX export. The smaller MIT model already provides a real browser-compatible option. No automatic print/handwriting classification is claimed.

## Multi-model comparison and printed benchmark

The OCR toolbar remembers the chosen model. Its existing download popover lists the other independently cached packs; choose Manage to switch to that model's installation controls. Compare models runs two installed providers sequentially on the same current image or PDF page, preserves the current editable output, and offers separately editable results. Only an explicit Use result replaces the current output. Manual model choice remains the default; no unvalidated automatic handwriting classifier or remote provider is enabled.

On the same eight manually transcribed printed fixtures in Chromium, pooled NFC code-point CER / whitespace-token WER was:

| Model          | All CER | All WER | Tamil CER | Mixed CER | Exact |
| -------------- | ------: | ------: | --------: | --------: | ----: |
| PaddleOCR v5   |   10.2% |   33.3% |      5.8% |     25.6% |   2/8 |
| Tesseract Best |   28.7% |   66.7% |     19.3% |     61.5% |   0/8 |

Tesseract added zero-width non-joiners to several correctly recognized words, returned an empty result for the Virakesari scan, and used a different column reading order. The raw OCR text remains editable and uncorrected. Its verified setup took about 2.0 s on localhost; UI-observed extraction took 0.26–1.91 s for individual fixtures. The browser test includes UI and decode overhead, so latency is not directly comparable to the worker-only PaddleOCR timings. This small benchmark supports retaining PaddleOCR as the default. The experimental handwriting provider matched one independent public handwritten word (0 character errors) and reopened offline; no broader handwriting accuracy or peak memory claim is made. Sarvam Vision was reviewed as a cloud-only optional future provider, deliberately not enabled because this implementation is local-first and has no approved server credential/configuration.
