import { FileUp, RotateCw, Trash2 } from 'lucide-react';
import { useRef, useState, useSyncExternalStore } from 'react';

import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@/components/ui/empty';
import { Field, FieldLabel } from '@/components/ui/field';
import {
  NativeSelect,
  NativeSelectOption,
} from '@/components/ui/native-select';
import {
  Popover,
  PopoverClose,
  PopoverContent,
  PopoverTitle,
  PopoverTrigger,
} from '@/components/ui/popover';
import { Progress } from '@/components/ui/progress';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { imageTypes } from '@/features/converter/ocr/image';
import type { Rotation } from '@/features/converter/ocr/types';
import type { useOcrDocument } from '@/features/converter/ocr/use-ocr-document';

const subscribeToHydration = () => () => {};
const clientIsHydrated = () => true;
const serverIsHydrated = () => false;

export function formatOcrBytes(bytes: number) {
  const unit = bytes >= 1024 ** 2 ? 'MiB' : 'KiB';
  return `${(bytes / (unit === 'MiB' ? 1024 ** 2 : 1024)).toFixed(1)} ${unit}`;
}

function ExtractButton({
  all,
  disabled,
  edited,
  onExtract,
}: {
  all?: boolean;
  disabled: boolean;
  edited: boolean;
  onExtract: () => void;
}) {
  const label = all ? 'Extract all pages' : 'Extract text';
  return (
    <Popover
      onOpenChange={(open, event) => {
        if (open && !edited) event.cancel();
      }}
    >
      <PopoverTrigger
        render={
          <Button
            variant={all ? 'outline' : 'default'}
            className="min-h-11"
            disabled={disabled}
          />
        }
        onClick={() => {
          if (!edited) onExtract();
        }}
      >
        {label}
      </PopoverTrigger>
      <PopoverContent align="start">
        <PopoverTitle>Replace your text edits?</PopoverTitle>
        <p>Copy or download your edits first if you want to keep them.</p>
        <div className="flex justify-end gap-2">
          <PopoverClose render={<Button variant="outline" />}>
            Keep editing
          </PopoverClose>
          <PopoverClose
            render={<Button variant="destructive" />}
            onClick={onExtract}
          >
            Replace text
          </PopoverClose>
        </div>
      </PopoverContent>
    </Popover>
  );
}

export function OcrSourcePanel({
  image,
  canExtract,
  busy,
  canCancel,
  rotation,
  edited,
  status,
  error,
  showProgress,
  progress,
  onFile,
  onPage,
  onRotate,
  onRemove,
  onExtract,
  onCancel,
}: {
  image: ReturnType<typeof useOcrDocument>['image'];
  canExtract: boolean;
  busy: boolean;
  canCancel: boolean;
  rotation: Rotation;
  edited: boolean;
  status: string;
  error: string;
  showProgress: boolean;
  progress?: number;
  onFile: (file: File) => void;
  onPage: (page: number) => void;
  onRotate: () => void;
  onRemove: () => void;
  onExtract: (action: 'ocr' | 'pdf') => void;
  onCancel: () => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const browse = useRef<HTMLButtonElement>(null);
  const [dragging, setDragging] = useState(false);
  // The browser can accept a file before React attaches the change handler.
  const hydrated = useSyncExternalStore(
    subscribeToHydration,
    clientIsHydrated,
    serverIsHydrated
  );
  const disabled = !hydrated || busy;
  const pdf = image?.pdf;

  return (
    <Card
      role="region"
      aria-labelledby="ocr-source-heading"
      size="sm"
      className="min-w-0 overflow-visible"
    >
      <CardHeader>
        <CardTitle>
          <h2 id="ocr-source-heading">Source</h2>
        </CardTitle>
      </CardHeader>
      <CardContent className="grid gap-2">
        <div className="flex h-16 min-w-0 items-center gap-2">
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium" title={image?.name}>
              {image?.name ?? 'Image or PDF'}
            </p>
            <p className="truncate text-xs text-muted-foreground tabular-nums">
              {image && formatOcrBytes(image.bytes)}
              {image?.dimensions &&
                ` · ${image.dimensions.width} × ${image.dimensions.height} px`}
            </p>
          </div>
          {pdf && (
            <Field className="w-auto gap-0.5">
              <FieldLabel htmlFor="ocr-pdf-page">PDF page</FieldLabel>
              <NativeSelect
                id="ocr-pdf-page"
                value={pdf.page}
                disabled={disabled}
                onChange={(event) => onPage(Number(event.currentTarget.value))}
              >
                {Array.from({ length: pdf.pages }, (_, index) => (
                  <NativeSelectOption key={index + 1} value={index + 1}>
                    {index + 1} of {pdf.pages}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            </Field>
          )}
          <Tooltip>
            <TooltipTrigger
              render={
                <Button
                  aria-label="Rotate 90°"
                  variant="ghost"
                  size="icon"
                  className="size-11"
                  disabled={disabled || !image}
                  onClick={onRotate}
                />
              }
            >
              <RotateCw aria-hidden="true" />
            </TooltipTrigger>
            <TooltipContent>Rotate 90°</TooltipContent>
          </Tooltip>
          <Tooltip>
            <TooltipTrigger
              render={
                <Button
                  aria-label="Remove file"
                  variant="ghost"
                  size="icon"
                  className="size-11"
                  disabled={disabled || !image}
                  onClick={() => {
                    onRemove();
                    requestAnimationFrame(() => browse.current?.focus());
                  }}
                />
              }
            >
              <Trash2 aria-hidden="true" />
            </TooltipTrigger>
            <TooltipContent>Remove file</TooltipContent>
          </Tooltip>
        </div>
        <div
          data-dragging={dragging && !disabled}
          className="relative grid h-(--ocr-work-area) min-w-0
            place-items-center overflow-hidden rounded-lg border border-dashed
            bg-background data-[dragging=true]:border-ring
            data-[dragging=true]:bg-accent"
          onDragOver={(event) => {
            event.preventDefault();
            event.dataTransfer.dropEffect = disabled ? 'none' : 'copy';
            if (!disabled) setDragging(true);
          }}
          onDragLeave={(event) => {
            if (
              !(event.relatedTarget instanceof Node) ||
              !event.currentTarget.contains(event.relatedTarget)
            )
              setDragging(false);
          }}
          onDrop={(event) => {
            event.preventDefault();
            setDragging(false);
            const file = event.dataTransfer.files[0];
            if (file && !disabled) onFile(file);
          }}
        >
          <input
            ref={input}
            id="ocr-image"
            hidden
            aria-label="Choose an image or PDF"
            type="file"
            accept={[...imageTypes, 'application/pdf', '.pdf'].join(',')}
            disabled={disabled}
            onChange={(event) => {
              const file = event.currentTarget.files?.[0];
              event.currentTarget.value = '';
              if (file) onFile(file);
            }}
          />
          {image ? (
            <div className="@container/preview relative h-full w-full bg-muted">
              <div
                className="absolute inset-0 grid place-items-center p-2 pb-14"
              >
                <div className="relative grid h-full w-full place-items-center">
                  {/* The preview is a user-owned object URL. */}
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    alt={
                      pdf
                        ? `Preview of PDF page ${pdf.page}`
                        : 'Selected image preview'
                    }
                    src={image.url}
                    data-rotation={rotation}
                    className="absolute max-h-full w-full object-contain
                      data-[rotation=180]:rotate-180
                      data-[rotation=270]:-rotate-90
                      data-[rotation=90]:rotate-90"
                    style={
                      rotation % 180
                        ? {
                            width: 'calc(var(--ocr-work-area) - 4rem)',
                            height: 'calc(100cqw - 1rem)',
                            maxHeight: 'none',
                            maxWidth: 'none',
                          }
                        : { height: '100%' }
                    }
                  />
                </div>
              </div>
              <Button
                ref={browse}
                variant="outline"
                className="absolute right-2 bottom-2 min-h-11"
                disabled={disabled}
                onClick={() => input.current?.click()}
              >
                Replace file
              </Button>
            </div>
          ) : (
            <Empty className="gap-2 p-3">
              <EmptyHeader>
                <EmptyMedia variant="icon" className="mb-0">
                  <FileUp aria-hidden="true" />
                </EmptyMedia>
                <EmptyTitle>Drop an image or PDF here</EmptyTitle>
              </EmptyHeader>
              <Button
                ref={browse}
                variant="outline"
                className="min-h-11"
                disabled={disabled}
                aria-describedby="ocr-image-help"
                onClick={() => input.current?.click()}
              >
                Browse files
              </Button>
              <EmptyDescription id="ocr-image-help" className="text-xs">
                JPEG, PNG, WebP, or PDF up to 20 MiB.
                <br />
                You can also paste an image. Images: up to 16 MP.
              </EmptyDescription>
            </Empty>
          )}
        </div>
        <div
          className="grid h-10 grid-rows-[minmax(0,1fr)_0.25rem] gap-1 text-xs
            leading-4 text-muted-foreground"
        >
          <div className="min-w-0 overflow-auto">
            <div role="status" id="ocr-progress-label">
              {status ||
                (!error &&
                  (pdf
                    ? 'Extract the selected page or read all pages in order.'
                    : image && rotation !== 0
                      ? `Rotation: ${rotation}°`
                      : ''))}
            </div>
            {error && (
              <Alert
                variant="destructive"
                className="border-0 bg-transparent p-0"
                role="alert"
              >
                <AlertDescription className="text-xs leading-4">
                  {error}
                </AlertDescription>
              </Alert>
            )}
          </div>
          <div>
            {showProgress && (
              <Progress
                aria-labelledby="ocr-progress-label"
                className="h-1"
                max={1}
                value={progress ?? null}
              />
            )}
          </div>
        </div>
      </CardContent>
      <CardFooter className="gap-2">
        <ExtractButton
          disabled={!canExtract || !image}
          edited={edited}
          onExtract={() => onExtract('ocr')}
        />
        {pdf && (
          <ExtractButton
            all
            disabled={!canExtract}
            edited={edited}
            onExtract={() => onExtract('pdf')}
          />
        )}
        <Button
          variant="ghost"
          className="ml-auto min-h-11"
          disabled={!canCancel}
          onClick={onCancel}
        >
          Cancel
        </Button>
      </CardFooter>
    </Card>
  );
}
