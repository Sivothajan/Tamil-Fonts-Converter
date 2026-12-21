'use client';

import { usePathname } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';

import { ModelSelect } from '@/components/model-select';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
} from '@/components/ui/field';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import EncodingBreadcrumb from '@/features/converter/components/encoding-breadcrumb';
import FontCombobox from '@/features/converter/components/font-combobox';
import TamilWordOutput, {
  TamilOutputLabel,
} from '@/features/converter/components/tamil-word-output';
import {
  convertText,
  encodeTamil,
} from '@/features/converter/lib/convert-text';
import {
  availableFonts,
  fontFamilyMap,
} from '@/features/converter/lib/font-families';
import { conversionHref } from '@/features/converter/lib/font-routes';
import {
  type ConversionPair,
  conversionPairSchema,
  sourceSchema,
} from '@/features/converter/lib/font-schemas';
import { getPriorityConversion } from '@/features/converter/lib/priority-conversions';
import { thanglishModels } from '@/features/converter/lib/thanglish-models';
import { useThanglish } from '@/features/converter/lib/use-thanglish';

const actionFeedbackDuration = 2000;

function ActionButtonLabel({
  label,
  confirmation,
  confirmed,
}: {
  label: string;
  confirmation: string;
  confirmed: boolean;
}) {
  return (
    <span className="inline-grid">
      <span
        aria-hidden={confirmed}
        className="col-start-1 row-start-1 aria-hidden:opacity-0
          motion-safe:transition-opacity"
      >
        {label}
      </span>
      <span
        aria-hidden={!confirmed}
        className="col-start-1 row-start-1 aria-hidden:opacity-0
          motion-safe:transition-opacity"
      >
        {confirmation}
      </span>
    </span>
  );
}

function fontStyle(font: keyof typeof fontFamilyMap) {
  return {
    fontFamily: fontFamilyMap[font],
  };
}

function readPair(pathname: string) {
  const [, direction, first, , second] = pathname.split('/');
  const result = conversionPairSchema.safeParse(
    direction === 'f'
      ? { from: first, to: second }
      : { from: second, to: first }
  );
  return result.data;
}

export default function Converter({
  initialPair,
}: {
  initialPair: ConversionPair;
}) {
  const pathname = usePathname();
  const { from, to } = readPair(pathname) ?? initialPair;
  const priorityConversion = getPriorityConversion({ from, to });
  const isThanglish = from === 'Thanglish';
  const thanglish = useThanglish(isThanglish);
  const [liveTyping, setLiveTyping] = useState(false);
  const [text, setText] = useState('');
  const canConvert = !isThanglish || (!liveTyping && text.length > 0);
  const [submittedText, setSubmittedText] = useState('');
  const [clearedAt, setClearedAt] = useState<number | null>(null);
  const [copyResult, setCopyResult] = useState<{
    output: string;
    status: 'copied' | 'failed';
  } | null>(null);
  const { output, unencoded } = useMemo(() => {
    if (from === 'Thanglish') {
      const tamil = thanglish.result?.segments.map(({ text }) => text).join('');
      return encodeTamil(tamil ?? '', to);
    }
    return {
      output: convertText(submittedText, from, to),
      unencoded: [],
    };
  }, [submittedText, from, to, thanglish.result]);
  const copyStatus = copyResult?.output === output ? copyResult.status : 'idle';

  useEffect(() => {
    if (copyResult?.status !== 'copied') return;

    const timeout = window.setTimeout(
      () => setCopyResult(null),
      actionFeedbackDuration
    );
    return () => window.clearTimeout(timeout);
  }, [copyResult]);

  useEffect(() => {
    if (clearedAt === null) return;

    const timeout = window.setTimeout(
      () => setClearedAt(null),
      actionFeedbackDuration
    );
    return () => window.clearTimeout(timeout);
  }, [clearedAt]);

  function selectPair(
    nextFrom: ConversionPair['from'],
    nextTo: ConversionPair['to']
  ) {
    setCopyResult(null);
    if (nextFrom !== 'Thanglish') {
      setSubmittedText(text);
      thanglish.cancelLive();
    } else if (liveTyping && !isThanglish) {
      thanglish.edit(text, text.length, true);
    }
    // Keep the current editor mounted while Next synchronizes the shareable URL.
    window.history.pushState(null, '', conversionHref(nextFrom, nextTo));
  }

  function selectSpelling(offset: number, spelling: string) {
    thanglish.select(offset, spelling);
    setCopyResult(null);
  }

  async function copyOutput() {
    try {
      await navigator.clipboard.writeText(output);
      setCopyResult({ output, status: 'copied' });
    } catch {
      setCopyResult({ output, status: 'failed' });
    }
  }

  return (
    <main
      className="mx-auto flex w-full max-w-6xl flex-col gap-4 px-4 py-4 sm:px-6
        sm:py-6"
    >
      <header className="flex flex-col gap-1.5">
        <EncodingBreadcrumb current="Converter" />
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
          {from} to {to}
        </h1>
        <p className="text-base text-muted-foreground">
          {isThanglish
            ? 'Type or paste Roman Tamil.'
            : 'Choose two fonts and paste your text.'}
        </p>
      </header>
      <Card size="sm">
        <CardContent>
          <form
            className="grid gap-3"
            onSubmit={(event) => {
              event.preventDefault();
              if (!canConvert) return;
              setCopyResult(null);
              if (isThanglish) thanglish.submit(text);
              else setSubmittedText(text);
            }}
          >
            <div className="flex flex-wrap items-end gap-3">
              <FieldGroup className="grid w-full max-w-md gap-3 sm:grid-cols-2">
                <FieldDescription id="font-picker-help" className="sr-only">
                  Type part of a name, then choose from the list.
                </FieldDescription>
                <FontCombobox
                  id="fontFrom"
                  label="From"
                  value={from}
                  other={to}
                  options={sourceSchema.options}
                  onChange={(font) => selectPair(font, to)}
                />
                <FontCombobox
                  id="fontTo"
                  label="To"
                  value={to}
                  other={from}
                  options={availableFonts}
                  onChange={(font) => selectPair(from, font)}
                />
              </FieldGroup>
              {isThanglish && (
                <div
                  className="flex min-h-10 flex-wrap items-center gap-x-4
                    gap-y-2 md:ms-auto"
                >
                  <Field orientation="horizontal" className="w-auto flex-wrap">
                    {thanglishModels.length > 1 ? (
                      <>
                        <FieldLabel htmlFor="thanglish-model">Model</FieldLabel>
                        <ModelSelect
                          id="thanglish-model"
                          value={thanglish.model.id}
                          options={thanglishModels.map(
                            ({ id, name, version }) => ({
                              value: id,
                              label: name + ' ' + version,
                            })
                          )}
                          onChange={(value) => {
                            const model = thanglishModels.find(
                              ({ id }) => id === value
                            );
                            if (!model) return;
                            setCopyResult(null);
                            thanglish.changeModel(model, text, liveTyping);
                          }}
                        />
                      </>
                    ) : (
                      <Badge
                        variant="outline"
                        title={`Version ${thanglish.model.version}`}
                      >
                        Model: {thanglish.model.name}
                      </Badge>
                    )}
                    <FieldDescription
                      role="status"
                      data-state={thanglish.modelStatus}
                      className="data-[state=failed]:text-destructive"
                    >
                      {thanglish.modelStatus === 'loading' &&
                        `Loading ${thanglish.model.name}…`}
                      {thanglish.modelStatus === 'failed' &&
                        `Could not load ${thanglish.model.name}.`}
                    </FieldDescription>
                  </Field>
                  <Field orientation="horizontal" className="w-auto shrink-0">
                    <Switch
                      id="live-typing"
                      checked={liveTyping}
                      onCheckedChange={(checked) => {
                        setLiveTyping(checked);
                        if (checked) {
                          setCopyResult(null);
                          thanglish.edit(text, text.length, true);
                        } else {
                          thanglish.cancelLive();
                        }
                      }}
                    />
                    <FieldLabel htmlFor="live-typing">Live typing</FieldLabel>
                  </Field>
                </div>
              )}
            </div>
            <FieldGroup className="grid gap-3 md:grid-cols-2">
              <Field>
                <FieldLabel
                  className="min-h-6 items-center text-base"
                  htmlFor="textInput"
                >
                  Text to convert
                </FieldLabel>
                <Textarea
                  id="textInput"
                  className="field-sizing-fixed h-(--editor-pane-height)
                    min-h-28 resize-y bg-background text-base leading-relaxed"
                  spellCheck={false}
                  style={isThanglish ? undefined : fontStyle(from)}
                  value={text}
                  onChange={(event) => {
                    const { value, selectionStart } = event.currentTarget;
                    setText(value);
                    setClearedAt(null);
                    if (isThanglish) {
                      thanglish.edit(value, selectionStart, liveTyping);
                      if (liveTyping) setCopyResult(null);
                    }
                  }}
                  placeholder={
                    isThanglish
                      ? 'Type Thanglish here…'
                      : 'இங்கே உரையை உள்ளிடவும்...'
                  }
                />
              </Field>
              <Field>
                {isThanglish && to === 'Unicode' ? (
                  <>
                    <TamilOutputLabel id="converted-tamil-label">
                      Converted text
                    </TamilOutputLabel>
                    <TamilWordOutput
                      labelId="converted-tamil-label"
                      segments={thanglish.result?.segments ?? []}
                      onSelect={selectSpelling}
                    />
                  </>
                ) : (
                  <>
                    <FieldLabel
                      className="min-h-6 items-center text-base"
                      htmlFor="textOutput"
                    >
                      Converted text
                    </FieldLabel>
                    <Textarea
                      id="textOutput"
                      className="field-sizing-fixed h-(--editor-pane-height)
                        min-h-28 resize-y bg-accent/40 text-base
                        leading-relaxed"
                      style={fontStyle(to)}
                      value={output}
                      placeholder="மாற்றப்பட்ட உரை இங்கே தோன்றும்..."
                      readOnly
                    />
                  </>
                )}
              </Field>
            </FieldGroup>
            {isThanglish && thanglish.stale && thanglish.result && (
              <Alert role="status">
                <AlertDescription>
                  Stale result from {thanglish.result.model.name}.
                  {!liveTyping && ' Select Convert to refresh.'}
                </AlertDescription>
              </Alert>
            )}
            {isThanglish && to !== 'Unicode' && thanglish.result && (
              <Field>
                <TamilOutputLabel id="tamil-preview-label">
                  Tamil preview (Unicode)
                </TamilOutputLabel>
                <TamilWordOutput
                  labelId="tamil-preview-label"
                  segments={thanglish.result.segments}
                  onSelect={selectSpelling}
                />
              </Field>
            )}
            {unencoded.length > 0 && (
              <Alert variant="destructive" role="status">
                <AlertDescription>
                  {to} has no mapping for these Tamil characters. They remain in
                  Unicode in the copied text (
                  {unencoded
                    .map(
                      (character) =>
                        `U+${character.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0')}`
                    )
                    .join(', ')}
                  ).
                </AlertDescription>
              </Alert>
            )}
            <div className="flex flex-wrap items-center gap-1.5">
              <Button
                type="submit"
                className="min-h-11 px-2 text-base"
                disabled={!canConvert}
              >
                Convert
              </Button>
              <Button
                type="button"
                variant="outline"
                className="min-h-11 border-warning/45 bg-warning/10 px-2
                  text-base text-warning hover:bg-warning/15 hover:text-warning"
                onClick={() => {
                  if (from !== 'Thanglish') selectPair(to, from);
                }}
                disabled={isThanglish || from === to}
              >
                Swap fonts
              </Button>
              <Button
                type="button"
                variant="destructive"
                data-cleared={clearedAt !== null}
                className="min-h-11 min-w-20 px-2 text-base
                  data-[cleared=true]:bg-destructive
                  data-[cleared=true]:text-destructive-foreground
                  data-[cleared=true]:hover:bg-destructive
                  motion-reduce:transition-none"
                onClick={() => {
                  setText('');
                  setSubmittedText('');
                  thanglish.reset();
                  setCopyResult(null);
                  setClearedAt(performance.now());
                }}
              >
                <ActionButtonLabel
                  label="Clear"
                  confirmation="Cleared!"
                  confirmed={clearedAt !== null}
                />
              </Button>
              <Button
                type="button"
                variant="outline"
                data-state={copyStatus}
                className="min-h-11 min-w-20 border-success/45 bg-success/10
                  px-2 text-base text-success hover:bg-success/15
                  hover:text-success data-[state=copied]:border-success
                  data-[state=copied]:bg-success
                  data-[state=copied]:text-success-foreground
                  data-[state=copied]:hover:bg-success
                  motion-reduce:transition-none"
                onClick={copyOutput}
                disabled={!output}
              >
                <ActionButtonLabel
                  label="Copy"
                  confirmation="Copied!"
                  confirmed={copyStatus === 'copied'}
                />
              </Button>
            </div>
            <FieldDescription
              role="status"
              data-state={
                isThanglish && thanglish.status === 'failed'
                  ? 'failed'
                  : copyStatus
              }
              className="min-h-6 text-base data-[state=failed]:text-destructive"
            >
              {copyStatus === 'copied' && (
                <span className="sr-only">Copied to clipboard.</span>
              )}
              {clearedAt !== null && (
                <span className="sr-only">Converter text cleared.</span>
              )}
              {copyStatus === 'failed' &&
                'Copy failed. Select the result to copy it.'}
              {isThanglish &&
                thanglish.modelStatus === 'ready' &&
                thanglish.status === 'pending' &&
                'Converting Thanglish…'}
              {isThanglish &&
                thanglish.status === 'failed' &&
                (liveTyping
                  ? 'Could not run the Tamil transliteration model. Edit the input to try again.'
                  : 'Could not run the Tamil transliteration model. Select Convert to try again.')}
            </FieldDescription>
          </form>
        </CardContent>
      </Card>
      {priorityConversion && (
        <p className="text-muted-foreground">
          {priorityConversion.description}
        </p>
      )}
    </main>
  );
}
