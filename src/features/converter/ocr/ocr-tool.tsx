'use client';

import { useEffect, useEffectEvent, useMemo, useRef, useState } from 'react';

import { ModelSelect } from '@/components/model-select';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Textarea } from '@/components/ui/textarea';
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
  getOcrModel,
  type OcrModelId,
  ocrModels,
  resolveOcrModelId,
} from './providers';
import { inspectTesseractAssets } from './tesseract-assets';
import { TesseractClient } from './tesseract-client';

type Task = 'download' | 'ocr' | 'pdf' | 'remove' | 'compare';
function createClient(id: OcrModelId) {
  return id === 'tesseract-best-tamil'
    ? new TesseractClient()
    : new OcrClient(id === 'tamil-handwritten');
}
type CompareResult = { id: OcrModelId; raw: string; text: string };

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
  const client = useMemo(() => createClient(modelId), [modelId]);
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
  const [compareOpen, setCompareOpen] = useState(false);
  const [compareTarget, setCompareTarget] = useState<OcrModelId>(
    'tesseract-best-tamil'
  );
  const [comparison, setComparison] = useState<CompareResult[] | null>(null);
  const [modelStates, setModelStates] = useState<
    Partial<Record<OcrModelId, 'cached' | 'missing' | 'incomplete'>>
  >({});
  const compareClient = useRef<ReturnType<typeof createClient> | null>(null);
  const otherModel =
    compareTarget === modelId
      ? modelId === defaultOcrModelId
        ? 'tesseract-best-tamil'
        : defaultOcrModelId
      : compareTarget;
  async function refreshModelStates() {
    const items = await Promise.all(
      ocrModels
        .filter((model) => model.available)
        .map(
          async (model) =>
            [model.id, (await checkModels(model.id)).status] as const
        )
    );
    setModelStates(Object.fromEntries(items));
  }
  function changeModel(value: unknown) {
    const next = resolveOcrModelId(value);
    if (next === modelId || operation.current) return;
    operationVersion.current++;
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
  }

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
      compareClient.current?.dispose();
    };
  }, [client, modelId]);

  async function chooseInput(file: File) {
    if (task === 'ocr' || task === 'pdf' || task === 'compare' || preparing)
      return;
    setError('');
    setNotice('');
    if (await source.chooseFile(file)) {
      setRotation(0);
      setComparison(null);
    }
  }

  const pasteImage = useEffectEvent((event: ClipboardEvent) => {
    if (task === 'ocr' || task === 'pdf' || task === 'compare' || preparing)
      return;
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

  async function compareModels() {
    if (!image || preparing || operation.current || otherModel === modelId)
      return;
    const controller = new AbortController();
    const { signal } = controller;
    operation.current = controller;
    setTask('compare');
    setComparison(null);
    setError('');
    setNotice('');
    setProgress({ stage: 'prepare' });
    try {
      const ready = await Promise.all([
        checkModels(modelId),
        checkModels(otherModel),
      ]);
      signal.throwIfAborted();
      if (!ready.every((status) => status.status === 'cached'))
        throw new Error('Download both models before comparing.');
      client.dispose();
      setEngine(false);
      const results: CompareResult[] = [];
      for (const id of [modelId, otherModel]) {
        signal.throwIfAborted();
        const current = createClient(id);
        compareClient.current = current;
        setProgress({ stage: 'initialize' });
        try {
          const report = (update: OcrProgress) => {
            if (!signal.aborted) setProgress(update);
          };
          await current.initialize(report);
          signal.throwIfAborted();
          const result = await current.recognize(image.blob, rotation, report);
          signal.throwIfAborted();
          results.push({ id, raw: result.text, text: result.text });
        } finally {
          current.dispose();
          if (compareClient.current === current) compareClient.current = null;
        }
      }
      signal.throwIfAborted();
      setComparison(results);
      setNotice(
        'Comparison ready. Choose a result or keep your current edits.'
      );
    } catch (failure) {
      if (!signal.aborted)
        setError(
          failure instanceof Error ? failure.message : 'Comparison failed.'
        );
    } finally {
      if (operation.current === controller) {
        operation.current = null;
        setTask(null);
        setProgress(null);
        setCancelling(false);
        if (signal.aborted) setNotice('Comparison cancelled.');
      }
    }
  }

  function cancel() {
    if (!operation.current || operation.current.signal.aborted) return;
    operation.current.abort();
    setCancelling(true);
    setEngine(false);
    client.cancel();
    compareClient.current?.cancel();
  }

  const extracting = task === 'ocr' || task === 'pdf' || task === 'compare';
  const assetProgress = isAssetProgress(progress);
  const modelSetup =
    task === 'download' ||
    task === 'remove' ||
    (extracting &&
      task !== 'compare' &&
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
              <ModelSelect
                label="OCR model"
                value={modelId}
                className="min-h-11 max-w-44 min-w-0"
                disabled={Boolean(task)}
                onChange={changeModel}
                options={ocrModels.map((model) => ({
                  value: model.id,
                  label: model.label,
                  disabled: !model.available,
                }))}
              />
              <OcrModelStatus
                modelId={modelId}
                modelStates={modelStates}
                onChoose={changeModel}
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
                  void refreshModelStates();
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
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-muted-foreground">
              Extract editable Tamil and English from images and scanned PDFs.
            </p>
            <Button
              variant="outline"
              size="sm"
              disabled={Boolean(task)}
              onClick={() => {
                setCompareOpen(!compareOpen);
                if (!compareOpen) void refreshModelStates();
              }}
            >
              Compare models
            </Button>
          </div>
          {compareOpen && (
            <Card size="sm" className="overflow-visible">
              <CardContent className="flex flex-wrap items-center gap-2">
                <span className="text-xs text-muted-foreground">
                  {getOcrModel(modelId).label}
                </span>
                <ModelSelect
                  label="Compare with"
                  value={otherModel}
                  className="min-h-10 max-w-full min-w-0"
                  disabled={Boolean(task)}
                  onChange={(value) =>
                    setCompareTarget(resolveOcrModelId(value))
                  }
                  options={ocrModels
                    .filter((model) => model.id !== modelId && model.available)
                    .map((model) => ({
                      value: model.id,
                      label:
                        model.label +
                        (modelStates[model.id] === 'cached'
                          ? ''
                          : ' (Download first)'),
                    }))}
                />
                <Button
                  size="sm"
                  disabled={
                    !image ||
                    preparing ||
                    Boolean(task) ||
                    assets?.status !== 'cached' ||
                    modelStates[otherModel] !== 'cached'
                  }
                  onClick={() => void compareModels()}
                >
                  Run comparison
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={Boolean(task)}
                  onClick={() => {
                    setCompareOpen(false);
                    setComparison(null);
                  }}
                >
                  Close
                </Button>
                <p className="w-full text-xs text-muted-foreground">
                  Both models must be installed. Compares the current image or
                  PDF page without replacing the output.
                </p>
              </CardContent>
            </Card>
          )}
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
              if (await source.selectPage(page)) {
                setRotation(0);
                setComparison(null);
              }
            }}
            onRotate={() => {
              setRotation(((rotation + 90) % 360) as Rotation);
              setComparison(null);
            }}
            onRemove={() => {
              source.clearDocument();
              setComparison(null);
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

        {comparison && (
          <section
            aria-label="OCR comparison"
            className="grid min-w-0 gap-3 md:grid-cols-2"
          >
            {comparison.map((result) => (
              <Card key={result.id} size="sm" className="min-w-0">
                <CardHeader>
                  <CardTitle>
                    <h2>{getOcrModel(result.id).label}</h2>
                  </CardTitle>
                </CardHeader>
                <CardContent className="grid gap-2">
                  <Textarea
                    id={'ocr-comparison-' + result.id}
                    aria-label={getOcrModel(result.id).label + ' comparison'}
                    value={result.text}
                    rows={6}
                    onChange={(event) =>
                      setComparison(
                        (previous) =>
                          previous?.map((entry) =>
                            entry.id === result.id
                              ? { ...entry, text: event.target.value }
                              : entry
                          ) ?? null
                      )
                    }
                  />
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setRaw(result.raw);
                      setText(result.text);
                      setComparison(null);
                      setNotice('Selected comparison result.');
                    }}
                  >
                    Use {getOcrModel(result.id).label} result
                  </Button>
                </CardContent>
              </Card>
            ))}
          </section>
        )}
        <p className="text-xs text-muted-foreground">
          Images, PDFs, and text are processed on this device.
        </p>
      </main>
    </TooltipProvider>
  );
}
