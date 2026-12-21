# Multi-model Tamil OCR Implementation Plan

**Goal:** Extend the existing /ocr experience with independently managed local OCR providers without regressing PaddleOCR, offline PDFs, or encoding conversion.

**Architecture:** Keep OcrClient as the PaddleOCR adapter. Introduce a provider registry for metadata, readiness, lifecycle and a common OcrResult; separate model-specific asset caches from shared shell. Extend the current UI rather than creating a separate route.
**Tech Stack:** Next.js, Bun, React, ONNX Runtime Web, Tesseract.js, Cache Storage, Web Workers.
**Spec:** User-approved all-in-one multi-model OCR prompt (2026-12-21). No commits or pushes.

## Global constraints

- PP-OCRv5 Tamil remains default and existing caches remain usable. No silent large downloads. All local providers process input on-device.
- Preserve image/PDF all-pages, cancellation, manual edits, font conversion, offline navigation and existing loading components.
- Cloud must be optional, explicit, server-credential-only and disabled when not configured.

## Tasks

1. Provider boundary and registry: add src/features/converter/ocr/providers.ts and tests. Define model IDs, label, capabilities, asset bytes, runtime, readiness, initialize/recognize/cancel/dispose/remove methods; adapt existing OcrClient. Tests: default ID, capability metadata, cache isolation, unknown ID rejection, canceled result ignored. Run bun test.
2. Model management: modify ocr-tool.tsx and ocr-model-status.tsx. Compact selector and one manager popover, per-provider installed/download/remove/retry state; keep shell cache separate, preserve current results and selected model; ensure only selected provider starts. Test default existing cache, canceled download, stale race, missing model, existing route and mobile.
3. Tesseract Best: pin official Tamil/English model files, checksum and license; add Tesseract.js local worker/WASM assets to build and offline storage, use independent cache and provider adapter. Tests: Tamil/English synthetic print, rotation, offline reload, cancellation, removal and migration. Benchmark against manually transcribed fixtures.
4. Handwriting: investigate MIT Tamil_Offline_Handwritten_OCR (670 MB) and Meenakshi (2.02 GB, words only); evaluate fine-tuned weights with manual ground truth and export/quantization/segmentation feasibility. Only enable optional explicitly downloaded model when browser evaluation succeeds; mark unverified as unsupported. Manual selection first; automatic routing only with measured classifier performance.
5. Comparison and cloud: add explicit Compare between installed providers, preserve editable text until selected. Consider opt-in Sarvam API only through server-side credentials and clear disclosure; no cloud transfer by default. Test unconfigured, missing provider, switch/cancel and stale content.
6. Verify: bun run lint, format:check, typecheck, test, knip, build, test:ocr:browser. Document precise size, CER/WER, latency/memory, license and unverified hardware in docs/OCR.md. Keep local changes uncommitted.

## Review focus

- Existing PaddleOCR assets and offline shell still work after migration.
- Missing assets cannot silently download a large model.
- Model switch and cancel cannot publish stale text or destroy edits.
- Shared runtime survives another model's removal.
- Word-only recognizers do not claim page-level support without tested segmentation.
