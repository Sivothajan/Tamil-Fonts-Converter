import { ChevronDown, CircleAlert, CircleCheck, Download } from 'lucide-react';
import { useRef, useState } from 'react';

import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible';
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemGroup,
  ItemTitle,
} from '@/components/ui/item';
import {
  Popover,
  PopoverContent,
  PopoverTitle,
  PopoverTrigger,
} from '@/components/ui/popover';
import { Progress } from '@/components/ui/progress';
import { Separator } from '@/components/ui/separator';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import type { inspectOcrAssets } from '@/features/converter/ocr/assets';
import {
  handwritingAssets,
  ocrAssets,
  pdfRuntimeVersion,
} from '@/features/converter/ocr/manifest';
import { formatOcrBytes } from '@/features/converter/ocr/ocr-source-panel';
import type { OcrProgress } from '@/features/converter/ocr/types';

import { getOcrModel, type OcrModelId, ocrModels } from './providers';
import { tesseractAssets } from './tesseract-assets';

export function isAssetProgress(progress: OcrProgress | null) {
  return progress && 'asset' in progress ? progress : null;
}

type SetupStage = OcrProgress['stage'] | 'cancel' | 'remove';

const stageLabels: Partial<Record<SetupStage, string>> = {
  prepare: 'Preparing OCR model download',
  download: 'Downloading OCR models',
  verify: 'Verifying OCR files',
  cache: 'Saving OCR files',
  initialize: 'Initializing OCR',
  shell: 'Saving the OCR page for offline use',
  cancel: 'Cancelling OCR model download',
  remove: 'Removing OCR models',
};

const assetNames = {
  recognition: 'Tamil recognition model',
  detection: 'Text detection model',
  dictionary: 'Character dictionary',
  wasm: 'ONNX WASM runtime',
} satisfies Record<keyof typeof ocrAssets.files, string>;

export function OcrModelStatus({
  modelId,
  modelStates,
  onChoose,
  assets,
  shell,
  engine,
  stageType,
  progress,
  message,
  error,
  busy,
  canCancel,
  onInspect,
  onDownload,
  onCancel,
  onRemove,
}: {
  modelId: OcrModelId;
  modelStates: Partial<Record<OcrModelId, 'cached' | 'missing' | 'incomplete'>>;
  onChoose: (value: OcrModelId) => void;
  assets: Awaited<ReturnType<typeof inspectOcrAssets>> | null;
  shell: boolean;
  engine: boolean;
  stageType?: SetupStage;
  progress: ReturnType<typeof isAssetProgress>;
  message: string;
  error: string;
  busy: boolean;
  canCancel: boolean;
  onInspect: () => void;
  onDownload: () => void;
  onCancel: () => void;
  onRemove: () => void;
}) {
  const model = getOcrModel(modelId);
  const modelFiles =
    modelId !== 'tesseract-best-tamil'
      ? Object.entries(
          modelId === 'tamil-handwritten'
            ? handwritingAssets.files
            : ocrAssets.files
        ).map(([key, asset]) => ({
          ...asset,
          label: assetNames[key as keyof typeof assetNames],
        }))
      : tesseractAssets.files.map((asset) => ({
          ...asset,
          label: asset.path.split('/').at(-1)!,
        }));
  const trigger = useRef<HTMLButtonElement>(null);
  const removeButton = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const saved = assets?.status === 'cached';
  const readyOffline = saved && shell;
  const availability = !assets
    ? 'Checking saved OCR files…'
    : readyOffline
      ? 'Ready offline'
      : saved
        ? 'Models saved · page unsaved'
        : assets.status === 'incomplete'
          ? 'Saved OCR files missing or damaged'
          : engine
            ? 'Ready for recognition this visit'
            : 'OCR models not downloaded';
  const percentage = progress
    ? Math.floor((progress.loaded / progress.total) * 100)
    : undefined;
  const ringValue = stageType === 'download' ? percentage : undefined;
  const showRing = Boolean(stageType);
  const stageLabel = stageType ? stageLabels[stageType] : undefined;
  const state =
    stageType ?? (error ? 'failed' : readyOffline ? 'ready' : 'not-downloaded');
  const canDownload = Boolean(assets && !busy && !readyOffline);
  const hasStoredModels = Boolean(assets && assets.status !== 'missing');
  const label = stageType
    ? [stageLabel, ringValue === undefined ? '' : ringValue + '%']
        .filter(Boolean)
        .join(' — ')
    : error
      ? 'OCR model download failed'
      : !assets
        ? 'Checking OCR models'
        : readyOffline
          ? 'OCR ready offline'
          : saved
            ? 'Save the OCR page offline'
            : 'Download OCR models';
  const Icon =
    showRing || (!readyOffline && !error)
      ? Download
      : error
        ? CircleAlert
        : CircleCheck;

  function changeOpen(next: boolean) {
    setOpen(next);
    if (next) onInspect();
    else setConfirmRemove(false);
  }

  return (
    <section aria-label="Offline OCR" className="shrink-0">
      <Popover open={open} onOpenChange={changeOpen}>
        <Tooltip disabled={open}>
          <TooltipTrigger
            render={
              <PopoverTrigger
                render={
                  <Button
                    ref={trigger}
                    variant="outline"
                    size="icon"
                    className="size-11"
                    aria-label={label}
                    data-model-state={state}
                  />
                }
              />
            }
          >
            <span
              className="relative grid size-7 shrink-0 place-items-center"
              aria-hidden="true"
            >
              {showRing && (
                <svg
                  viewBox="0 0 28 28"
                  fill="none"
                  data-model-ring={
                    ringValue === undefined ? 'indeterminate' : 'determinate'
                  }
                  className="absolute inset-0 size-full -rotate-90"
                >
                  <circle
                    cx="14"
                    cy="14"
                    r="12"
                    strokeWidth="2"
                    className="stroke-border"
                  />
                  <circle
                    cx="14"
                    cy="14"
                    r="12"
                    pathLength="100"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeDasharray={
                      ringValue === undefined
                        ? '26 74'
                        : ringValue + ' ' + (100 - ringValue)
                    }
                    data-indeterminate={ringValue === undefined}
                    className="origin-center stroke-ring
                      motion-safe:data-[indeterminate=true]:animate-spin"
                  />
                </svg>
              )}
              {(!showRing || stageType === 'download') && <Icon />}
            </span>
          </TooltipTrigger>
          <TooltipContent
            role="tooltip"
            side="bottom"
            align="end"
            className="duration-0 data-[state=delayed-open]:animate-none
              data-open:animate-none data-closed:animate-none"
          >
            {label}
          </TooltipContent>
        </Tooltip>
        <PopoverContent
          align="end"
          sideOffset={6}
          finalFocus={trigger}
          className="h-[min(32rem,var(--available-height))] w-80
            max-w-(--available-width) scrollbar-thin [scrollbar-gutter:stable]
            gap-3 overflow-auto bg-card p-3 opacity-100 duration-0
            motion-safe:data-open:animate-none
            motion-safe:data-closed:animate-none [&>*]:shrink-0"
        >
          <div className="grid gap-1">
            <PopoverTitle className="text-base">OCR models</PopoverTitle>
            <p className="text-xs text-muted-foreground">
              Download once to use OCR offline in this browser.
            </p>
          </div>
          <p className="text-sm">
            {model.label}{' '}
            <span className="text-muted-foreground">· Tamil and English</span>
          </p>
          <div
            className="grid gap-1.5 text-xs text-muted-foreground tabular-nums"
          >
            <p className="font-medium text-foreground">
              {stageLabel || (error ? 'Download failed' : availability)}
            </p>
            {showRing && stageType !== 'remove' && (
              <Progress
                aria-label="OCR download details"
                value={percentage ?? null}
              />
            )}
            {progress && (
              <>
                <p>
                  {formatOcrBytes(progress.loaded)} /{' '}
                  {formatOcrBytes(progress.total)} · {percentage}%
                </p>
                {progress.loaded > progress.downloaded && (
                  <p>Includes previously saved files.</p>
                )}
                {progress.bytesPerSecond && (
                  <p>
                    {formatOcrBytes(progress.bytesPerSecond)}/s · about{' '}
                    {Math.ceil(progress.secondsRemaining ?? 0)} s left for this
                    file
                  </p>
                )}
              </>
            )}
            {error && !showRing && (
              <Alert variant="destructive">
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            )}
            {message && !showRing && !error && <p>{message}</p>}
          </div>
          {canCancel && (
            <Button
              variant="outline"
              className="min-h-11 w-full"
              onClick={onCancel}
            >
              Cancel download
            </Button>
          )}
          {canDownload && (
            <Button className="min-h-11 w-full" onClick={onDownload}>
              {error
                ? 'Retry download'
                : saved
                  ? 'Save offline page'
                  : 'Download OCR files'}
            </Button>
          )}
          <Separator />
          <div className="grid gap-1 text-xs text-muted-foreground">
            <p className="font-medium text-foreground">Other models</p>
            <ItemGroup>
              {ocrModels
                .filter((entry) => entry.id !== modelId)
                .map((entry) => (
                  <Item
                    key={entry.id}
                    role="listitem"
                    size="xs"
                    variant="outline"
                  >
                    <ItemContent className="min-w-0">
                      <ItemTitle className="line-clamp-none leading-snug">
                        {entry.label}
                      </ItemTitle>
                      <ItemDescription>
                        {formatOcrBytes(entry.bytes)}
                      </ItemDescription>
                      <Badge
                        variant={
                          modelStates[entry.id] === 'cached'
                            ? 'secondary'
                            : modelStates[entry.id] === 'incomplete'
                              ? 'destructive'
                              : 'outline'
                        }
                      >
                        {modelStates[entry.id] === 'cached'
                          ? 'Installed'
                          : modelStates[entry.id] === 'incomplete'
                            ? 'Incomplete'
                            : 'Not downloaded'}
                      </Badge>
                    </ItemContent>
                    <ItemActions>
                      <Button
                        variant="ghost"
                        size="sm"
                        className="min-h-10"
                        disabled={busy || !entry.available}
                        onClick={() => onChoose(entry.id)}
                      >
                        Manage
                      </Button>
                    </ItemActions>
                  </Item>
                ))}
            </ItemGroup>
          </div>
          <Separator />
          <Collapsible className="text-xs">
            <CollapsibleTrigger
              render={
                <Button
                  variant="ghost"
                  size="sm"
                  className="group w-full justify-between"
                />
              }
            >
              Technical details
              <ChevronDown
                data-icon="inline-end"
                className="group-aria-expanded:rotate-180"
              />
            </CollapsibleTrigger>
            <CollapsibleContent>
              <dl className="grid gap-1.5 pt-1 text-muted-foreground">
                {progress && (
                  <div>
                    <dt className="font-medium text-foreground">
                      Current file
                    </dt>
                    <dd className="break-all">{progress.asset}</dd>
                  </div>
                )}
                <div>
                  <dt className="font-medium text-foreground">
                    Model identifier
                  </dt>
                  <dd>{model.id}</dd>
                </div>
                {modelFiles.map((file) => (
                  <div key={file.path}>
                    <dt className="font-medium text-foreground">
                      {file.label}
                    </dt>
                    <dd className="break-all tabular-nums">
                      {file.path.split('/').at(-1)} ·{' '}
                      {formatOcrBytes(file.bytes)}
                    </dd>
                  </div>
                ))}
                <div>
                  <dt className="font-medium text-foreground">
                    Verified model and WASM storage
                  </dt>
                  <dd className="tabular-nums">
                    {formatOcrBytes(assets?.bytes ?? 0)} /{' '}
                    {formatOcrBytes(model.bytes ?? 0)}
                  </dd>
                </div>
                <div>
                  <dt className="font-medium text-foreground">
                    Runtime versions
                  </dt>
                  <dd>
                    {modelId !== 'tesseract-best-tamil'
                      ? 'ONNX ' + ocrAssets.runtimeVersion
                      : 'Tesseract.js 7.0.0'}{' '}
                    · PDF.js {pdfRuntimeVersion}
                  </dd>
                </div>
                <div>
                  <dt className="font-medium text-foreground">OCR engine</dt>
                  <dd>
                    {engine
                      ? 'Initialized for recognition'
                      : 'Starts when needed'}
                  </dd>
                </div>
                <div>
                  <dt className="font-medium text-foreground">
                    OCR page and PDF reader
                  </dt>
                  <dd>
                    {shell
                      ? 'Saved with the OCR worker and required page assets'
                      : 'Offline files unavailable'}
                  </dd>
                </div>
              </dl>
            </CollapsibleContent>
          </Collapsible>
          {!busy &&
            hasStoredModels &&
            (confirmRemove ? (
              <div className="grid gap-2">
                <p className="text-xs">
                  Remove the saved models and WASM runtime from this browser?
                </p>
                <div className="flex flex-wrap gap-2">
                  <Button
                    variant="destructive"
                    className="min-h-11"
                    onClick={() => {
                      onRemove();
                      changeOpen(false);
                    }}
                  >
                    Remove files
                  </Button>
                  <Button
                    variant="outline"
                    className="min-h-11"
                    autoFocus
                    onClick={() => {
                      setConfirmRemove(false);
                      requestAnimationFrame(() =>
                        removeButton.current?.focus()
                      );
                    }}
                  >
                    Keep files
                  </Button>
                </div>
              </div>
            ) : (
              <Button
                ref={removeButton}
                variant="destructive"
                className="min-h-11 w-full"
                onClick={() => setConfirmRemove(true)}
              >
                Remove downloaded models
              </Button>
            ))}
        </PopoverContent>
      </Popover>
      <span role="status" className="sr-only">
        {stageLabel || error || message || availability}
      </span>
      {showRing && (
        <span
          role="progressbar"
          aria-label="OCR file setup"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={ringValue}
          className="sr-only"
        />
      )}
    </section>
  );
}
