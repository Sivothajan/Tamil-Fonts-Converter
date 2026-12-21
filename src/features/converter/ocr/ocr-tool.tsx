'use client';

import { useEffect, useEffectEvent, useMemo, useRef, useState } from 'react';

import {
  NativeSelect,
  NativeSelectOption,
} from '@/components/ui/native-select';
import { TooltipProvider } from '@/components/ui/tooltip';
import { inspectOcrAssets } from '@/features/converter/ocr/assets';
import { OcrClient } from '@/features/converter/ocr/client';
import {
  isAssetProgress,
  OcrModelStatus,
} from '@/features/converter/ocr/ocr-model-status';
import { OcrResultPanel } from '@/features/converter/ocr/ocr-result-panel';
import { OcrSourcePanel } from '@/features/converter/ocr/ocr-source-panel';
import { hasOcrShell, prepareOcrShell } from '@/features/converter/ocr/offline';
import type { OcrProgress, Rotation } from '@/features/converter/ocr/types';
import { useOcrDocument } from '@/features/converter/ocr/use-ocr-document';

import { handwritingAssets } from './manifest';
import {
  defaultOcrModelId,
  type OcrModelId,
  ocrModels,
  resolveOcrModelId,
} from './providers';
import { inspectTesseractAssets } from './tesseract-assets';
import { TesseractClient } from './tesseract-client';

type Task = 'download' | 'ocr' | 'pdf' | 'remove';

async function checkModels(id: OcrModelId = defaultOcrModelId) {
  return (
    id === 'tesseract-best-tamil'
      ? inspectTesseractAssets()
      : inspectOcrAssets(
          id === 'tamil-handwritten' ? handwritingAssets : undefined
        )
  ).catch(() => ({
    status: 'missing' as const,
    bytes: 0,
  }));
}

function progressLabel(progress: OcrProgress | null) {
  switch (progress?.stage) {
    case 'download':
      return `Downloading ${progress.asset}…`;
    case 'verify':
      return `Verifying ${progress.asset}…`;
    case 'cache':
      return `Caching ${progress.asset}…`;
    case 'initialize':
      return 'Initializing the OCR engine…';
    case 'shell':
      return 'Saving the OCR page and PDF reader…';
    case 'decode':
      return 'Preparing the image…';
    case 'detect':
      return 'Finding text regions…';
    case 'recognize':
      return 'Recognizing text…';
    case 'assemble':
      return 'Preparing extracted text…';
    default:
      return 'Preparing OCR files…';
  }
}

export default function OcrTool() {
  const [modelId, setModelId] = useState<OcrModelId>(defaultOcrModelId);
  const client = useMemo(
    () =>
      modelId === 'tesseract-best-tamil'
        ? new TesseractClient()
        : new OcrClient(modelId === 'tamil-handwritten'),
    [modelId]
  );
  useEffect(() => {
    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled) return;
      try {
        setModelId(resolveOcrModelId(localStorage.getItem('tfc-ocr-model')));
      } catch {
        /* storage unavailable */
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);
  const source = useOcrDocument();
  const { image, preparing, documentError } = source;
  const [rotation, setRotation] = useState<Rotation>(0);
  const [text, setText] = useState('');
  const [raw, setRaw] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [modelMessage, setModelMessage] = useState('');
  const [modelError, setModelError] = useState('');
  const [task, setTask] = useState<Task | null>(null);
  const [progress, setProgress] = useState<OcrProgress | null>(null);
  const [pdfProgress, setPdfProgress] = useState<{
    page: number;
    total: number;
  } | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const [assets, setAssets] = useState<Awaited<
    ReturnType<typeof checkModels>
  > | null>(null);
  const [shell, setShell] = useState(false);
  const [engine, setEngine] = useState(false);
  const operation = useRef<AbortController | null>(null);
  const operationVersion = useRef(0);

  useEffect(() => {
    const controller = new AbortController();
    void Promise.all([
      checkModels(modelId),
      hasOcrShell().catch(() => false),
    ]).then(([files, saved]) => {
      if (controller.signal.aborted || operation.current) return;
      setAssets(files);
      setShell(saved);
    });
    return () => {
      controller.abort();
      operation.current?.abort();
      operation.current = null;
      client.dispose();
    };
  }, [client, modelId]);

  async function chooseInput(file: File) {
    if (task === 'ocr' || task === 'pdf' || preparing) return;
    setError('');
    setNotice('');
    if (await source.chooseFile(file)) setRotation(0);
  }

  const pasteImage = useEffectEvent((event: ClipboardEvent) => {
    if (task === 'ocr' || task === 'pdf' || preparing) return;
    const clipboard = event.clipboardData;
    const file =
      Array.from(clipboard?.files ?? []).find(({ type }) =>
        type.startsWith('image/')
      ) ??
      Array.from(clipboard?.items ?? [])
        .find(({ kind, type }) => kind === 'file' && type.startsWith('image/'))
        ?.getAsFile();
    if (!file) return;
    event.preventDefault();
    void chooseInput(file);
  });

  useEffect(() => {
    const onPaste = (event: ClipboardEvent) => pasteImage(event);
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, []);

  function finishResult(result: string, message: string, limit = '') {
    if (result) {
      setRaw(result);
      setText(result);
    }
    setNotice([message, limit].filter(Boolean).join(' '));
  }

  async function extractPdf(
    pdf: { page: number; pages: number },
    signal: AbortSignal,
    report: (update: OcrProgress) => void
  ) {
    const pages: string[] = [];
    let truncated = 0;
    for (let page = 1; page <= pdf.pages; page++) {
      signal.throwIfAborted();
      setPdfProgress({ page, total: pdf.pages });
      setProgress(null);
      try {
        const blob = await source.renderPage(page, signal);
        signal.throwIfAborted();
        const result = await client.recognize(
          blob,
          page === pdf.page ? rotation : 0,
          report
        );
        signal.throwIfAborted();
        if (result.text) pages.push(result.text);
        if (result.truncated) truncated++;
      } catch (error) {
        signal.throwIfAborted();
        const message =
          error instanceof Error ? error.message : 'Text extraction failed.';
        throw new Error(
          `Could not extract page ${page} of ${pdf.pages}. ${message}`,
          { cause: error }
        );
      }
    }
    report({ stage: 'assemble' });
    finishResult(
      pages.join('\n\n'),
      pages.length
        ? `Found text on ${pages.length} of ${pdf.pages} PDF pages. Review it before use.`
        : `No text found across ${pdf.pages} PDF pages.`,
      truncated
        ? `Reached the text region limit on ${truncated} PDF ${truncated === 1 ? 'page' : 'pages'}. Review those pages against the scan.`
        : ''
    );
  }

  async function start(action: Task) {
    const modelAction = action === 'download' || action === 'remove';
    if (
      !assets ||
      operation.current ||
      (preparing && !modelAction) ||
      (action === 'ocr' && !image) ||
      (action === 'pdf' && !image?.pdf)
    )
      return;
    const controller = new AbortController();
    const { signal } = controller;
    operationVersion.current++;
    operation.current = controller;
    setTask(action);
    if (!modelAction) {
      setError('');
      source.clearDocumentError();
      setNotice('');
    }
    setModelMessage('');
    setModelError('');
    setProgress({ stage: 'prepare' });
    let initialized = false;
    try {
      if (action === 'remove') {
        setEngine(false);
        await client.removeModels();
        signal.throwIfAborted();
        setModelMessage('Downloaded models removed.');
        return;
      }
      if (assets.status !== 'cached')
        void navigator.storage?.persist?.().catch(() => false);
      if (action === 'download' && engine) {
        const currentAssets = await checkModels(modelId);
        signal.throwIfAborted();
        if (currentAssets.status !== 'cached') {
          client.dispose();
          setEngine(false);
        }
      }
      const report = (update: OcrProgress) => {
        if (!signal.aborted) setProgress(update);
      };
      await client.initialize(report);
      signal.throwIfAborted();
      initialized = true;
      setEngine(true);

      if (action === 'download') {
        const files = await checkModels(modelId);
        signal.throwIfAborted();
        setAssets(files);
        if (files.status !== 'cached')
          throw new Error(
            'Models are ready for this visit. Free some browser storage and retry to save them.'
          );
        report({ stage: 'shell' });
        const saved = await prepareOcrShell(signal);
        signal.throwIfAborted();
        setShell(saved);
        if (!saved)
          throw new Error(
            'Models saved. Could not save the page and PDF reader. Reconnect or free some browser storage and retry.'
          );
      } else if (action === 'pdf' && image?.pdf) {
        await extractPdf(image.pdf, signal, report);
      } else if (image) {
        const result = await client.recognize(image.blob, rotation, report);
        signal.throwIfAborted();
        report({ stage: 'assemble' });
        finishResult(
          result.text,
          result.text
            ? `Read ${result.regions.length} text ${result.regions.length === 1 ? 'region' : 'regions'}. Review the text before use.`
            : 'No text found. Try rotating the image or using a clearer scan.',
          result.truncated
            ? 'Reached the text region limit. Split the image into smaller sections and try again.'
            : ''
        );
      }
    } catch (failure) {
      if (!signal.aborted) {
        const message =
          failure instanceof Error
            ? failure.message
            : 'OCR could not complete this request.';
        if (modelAction || !initialized) setModelError(message);
        if (!modelAction) setError(message);
      }
    } finally {
      const files = await checkModels(modelId);
      if (operation.current === controller) {
        operation.current = null;
        setAssets(files);
        setTask(null);
        setProgress(null);
        setPdfProgress(null);
        setCancelling(false);
        if (signal.aborted) {
          if (action === 'download')
            setModelMessage(
              'Download cancelled. Verified files are kept for retry.'
            );
          else setNotice('OCR cancelled.');
        }
      }
    }
  }

  function cancel() {
    if (!operation.current || operation.current.signal.aborted) return;
    operation.current.abort();
    setCancelling(true);
    setEngine(false);
    client.cancel();
  }

  const extracting = task === 'ocr' || task === 'pdf';
  const assetProgress = isAssetProgress(progress);
  const modelSetup =
    task === 'download' ||
    task === 'remove' ||
    (extracting &&
      !pdfProgress &&
      (!progress ||
        ['prepare', 'download', 'verify', 'cache', 'initialize'].includes(
          progress.stage
        )));
  const pageFraction =
    progress?.stage === 'recognize' ? progress.completed / progress.total : 0;
  const progressValue = assetProgress
    ? assetProgress.loaded / assetProgress.total
    : pdfProgress
      ? (pdfProgress.page - 1 + pageFraction) / pdfProgress.total
      : progress?.stage === 'recognize'
        ? pageFraction
        : undefined;
  const sourceStatus =
    cancelling && extracting
      ? 'Cancelling OCR…'
      : preparing
        ? 'Preparing preview…'
        : extracting
          ? pdfProgress
            ? `${progress ? 'Reading' : 'Rendering'} page ${pdfProgress.page} of ${pdfProgress.total}…`
            : progressLabel(progress)
          : '';

  return (
    <TooltipProvider>
      <main
        className="mx-auto flex w-full max-w-6xl flex-col gap-4 px-4 py-4
          sm:px-6 sm:py-6"
      >
        <header className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between gap-3">
            <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
              Tamil OCR
            </h1>
            <div className="flex min-w-0 items-center gap-2">
              <NativeSelect
                aria-label="OCR model"
                value={modelId}
                className="max-w-44"
                disabled={Boolean(task)}
                onChange={(event) => {
                  const next = resolveOcrModelId(event.target.value);
                  if (next === modelId) return;
                  setAssets(null);
                  setEngine(false);
                  setModelError('');
                  setModelMessage('');
                  setModelId(next);
                  try {
                    localStorage.setItem('tfc-ocr-model', next);
                  } catch {
                    /* storage unavailable */
                  }
                }}
              >
                {ocrModels.map((model) => (
                  <NativeSelectOption
                    key={model.id}
                    value={model.id}
                    disabled={!model.available}
                  >
                    {model.label}
                    {!model.available ? ' (Experimental)' : ''}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
              <OcrModelStatus
                modelId={modelId}
                assets={assets}
                shell={shell}
                engine={engine}
                stageType={
                  modelSetup
                    ? cancelling
                      ? 'cancel'
                      : task === 'remove'
                        ? 'remove'
                        : (progress?.stage ?? 'prepare')
                    : undefined
                }
                progress={assetProgress}
                message={modelMessage}
                error={modelError}
                busy={Boolean(task)}
                canCancel={
                  (task === 'download' || (extracting && modelSetup)) &&
                  !cancelling
                }
                onInspect={async () => {
                  if (operation.current) return;
                  const version = operationVersion.current;
                  const [files, saved] = await Promise.all([
                    checkModels(modelId),
                    hasOcrShell().catch(() => false),
                  ]);
                  if (version !== operationVersion.current) return;
                  setAssets(files);
                  setShell(saved);
                }}
                onDownload={() => void start('download')}
                onCancel={cancel}
                onRemove={() => void start('remove')}
              />
            </div>
          </div>
          <p className="min-h-12 text-muted-foreground sm:min-h-6">
            Extract editable Tamil and English from images and scanned PDFs.
          </p>
        </header>

        <div className="grid min-w-0 gap-4 md:grid-cols-2">
          <OcrSourcePanel
            image={image}
            canExtract={Boolean(
              assets &&
              !task &&
              !preparing &&
              (modelId === defaultOcrModelId || assets.status === 'cached')
            )}
            busy={extracting || preparing}
            canCancel={preparing || (!cancelling && extracting)}
            rotation={rotation}
            edited={text !== raw}
            status={sourceStatus || (!error && !documentError ? notice : '')}
            error={documentError || error}
            showProgress={preparing || (extracting && !modelSetup)}
            progress={progressValue}
            onFile={(file) => void chooseInput(file)}
            onPage={async (page) => {
              setNotice('');
              setError('');
              if (await source.selectPage(page)) setRotation(0);
            }}
            onRotate={() => setRotation(((rotation + 90) % 360) as Rotation)}
            onRemove={() => {
              source.clearDocument();
              setRotation(0);
              setError('');
              setNotice('Source removed.');
            }}
            onExtract={(action) => void start(action)}
            onCancel={() => {
              if (preparing) {
                source.cancelPreparation();
                setNotice('File preparation cancelled.');
              } else {
                cancel();
              }
            }}
          />
          <OcrResultPanel
            text={text}
            edited={text !== raw}
            busy={extracting}
            onEdit={setText}
            onReset={() => setText(raw)}
          />
        </div>

        <p className="text-xs text-muted-foreground">
          Images, PDFs, and text are processed on this device.
        </p>
      </main>
    </TooltipProvider>
  );
}
