import { Copy, Download, History, Pencil } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';

import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Textarea } from '@/components/ui/textarea';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import FontCombobox from '@/features/converter/components/font-combobox';
import { encodeTamil } from '@/features/converter/lib/convert-text';
import {
  availableFonts,
  fontFamilyMap,
} from '@/features/converter/lib/font-families';
import type { ConversionPair } from '@/features/converter/lib/font-schemas';

type Encoding = ConversionPair['to'];

function saveText(text: string, encoding: Encoding) {
  const url = URL.createObjectURL(
    new Blob([text], { type: 'text/plain;charset=utf-8' })
  );
  const link = document.createElement('a');
  link.href = url;
  link.download = `tamil-ocr-${encoding.toLowerCase()}.txt`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function hasPreviewFont(encoding: Encoding) {
  const families = fontFamilyMap[encoding].split(',').slice(0, -1);
  const installed = await Promise.all(
    families.map(async (family) => {
      const name = family.trim().replaceAll('"', '');
      try {
        const faces = await document.fonts.load(`16px "${name}"`);
        if (faces.length) return true;
        await new FontFace('OcrPreviewProbe', `local("${name}")`).load();
        return true;
      } catch {
        return false;
      }
    })
  );
  return installed.some(Boolean);
}

export function OcrResultPanel({
  text,
  edited,
  busy,
  onEdit,
  onReset,
}: {
  text: string;
  edited: boolean;
  busy: boolean;
  onEdit: (text: string) => void;
  onReset: () => void;
}) {
  const [encoding, setEncoding] = useState<Encoding>('Unicode');
  const [editUnicode, setEditUnicode] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [fontCheck, setFontCheck] = useState<{
    encoding: Encoding;
    available: boolean;
  }>();
  const legacy = encoding !== 'Unicode';
  const hasText = text.length > 0;
  const editable = !legacy || editUnicode;
  const { output, unencoded } = useMemo(
    () => encodeTamil(text, encoding),
    [text, encoding]
  );
  const characters = useMemo(() => Array.from(text).length, [text]);

  useEffect(() => {
    if (encoding === 'Unicode' || !hasText) return;
    let current = true;
    void hasPreviewFont(encoding).then((available) => {
      if (current) setFontCheck({ encoding, available });
    });
    return () => {
      current = false;
    };
  }, [encoding, hasText]);

  useEffect(() => {
    if (!feedback) return;
    const timer = setTimeout(() => setFeedback(''), 5000);
    return () => clearTimeout(timer);
  }, [feedback]);

  const description = unencoded.length
    ? `${encoding} has no mapping for ${unencoded.length} distinct Tamil characters. They stay in Unicode.`
    : legacy && text && fontCheck?.encoding === encoding && !fontCheck.available
      ? `${encoding} preview font unavailable. Copy and download still export the selected encoding.`
      : legacy
        ? editable
          ? `Editing Unicode. Copy and download export ${encoding}.`
          : 'Read-only preview. Use Edit Unicode to change the text.'
        : 'Edit the extracted text before copying or saving it.';

  return (
    <Card
      role="region"
      aria-labelledby="ocr-output-heading"
      size="sm"
      className="min-w-0 overflow-visible"
    >
      <CardHeader>
        <CardTitle>
          <h2 id="ocr-output-heading">Extracted text</h2>
        </CardTitle>
      </CardHeader>
      <CardContent className="grid gap-2">
        <div className="flex h-16 min-w-0 items-end gap-2">
          <div className="min-w-0 flex-1">
            <FontCombobox
              id="ocr-output-encoding"
              label="Output encoding"
              value={encoding}
              options={availableFonts}
              describedBy="ocr-output-help"
              onChange={(font) => {
                setEncoding(font);
                setEditUnicode(false);
                setFeedback('');
              }}
            />
          </div>
          <Button
            variant="ghost"
            className="min-h-11"
            aria-pressed={legacy && editUnicode}
            disabled={!legacy}
            onClick={() => setEditUnicode(!editUnicode)}
          >
            <Pencil data-icon="inline-start" aria-hidden="true" /> Edit Unicode
          </Button>
          <Tooltip>
            <TooltipTrigger
              render={
                <Button
                  aria-label="Restore OCR text"
                  variant="ghost"
                  size="icon"
                  className="size-11"
                  disabled={!edited || busy}
                  onClick={() => {
                    onReset();
                    setFeedback('Restored the original OCR text.');
                  }}
                />
              }
            >
              <History aria-hidden="true" />
            </TooltipTrigger>
            <TooltipContent>Restore OCR text</TooltipContent>
          </Tooltip>
        </div>
        <div className="relative h-(--ocr-work-area) min-w-0">
          <Textarea
            id="ocr-extracted-text"
            aria-label={editable ? 'Extracted text' : `${encoding} output`}
            aria-describedby="ocr-output-help"
            className="field-sizing-fixed h-full min-h-0 resize-none
              [scrollbar-gutter:stable] border-border bg-background p-3
              text-base leading-relaxed focus-visible:ring-2 md:text-base"
            lang={editable ? 'ta' : undefined}
            style={{
              fontFamily: fontFamilyMap[editable ? 'Unicode' : encoding],
            }}
            value={editable ? text : output}
            onChange={(event) => onEdit(event.currentTarget.value)}
            readOnly={!editable || busy}
            spellCheck={false}
            placeholder={
              editable
                ? 'Extract text from your source, or type here.'
                : 'Converted text appears here.'
            }
          />
        </div>
        <p
          id="ocr-output-help"
          role="status"
          className="h-10 overflow-auto text-xs leading-4 text-muted-foreground"
        >
          {feedback || description}
        </p>
      </CardContent>
      <CardFooter className="gap-2">
        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                aria-label="Copy"
                variant="outline"
                className="min-h-11"
                disabled={!output}
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(output);
                    setFeedback(`Copied ${encoding} text.`);
                  } catch {
                    if (legacy) setEditUnicode(false);
                    setFeedback(
                      'Could not copy automatically. Select the output and copy it manually.'
                    );
                  }
                }}
              />
            }
          >
            <Copy data-icon="inline-start" aria-hidden="true" /> Copy
          </TooltipTrigger>
          <TooltipContent>Copy {encoding} text</TooltipContent>
        </Tooltip>
        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                aria-label="Download text"
                variant="outline"
                className="min-h-11"
                disabled={!output}
                onClick={() => saveText(output, encoding)}
              />
            }
          >
            <Download data-icon="inline-start" aria-hidden="true" /> Download
          </TooltipTrigger>
          <TooltipContent>Download {encoding} text</TooltipContent>
        </Tooltip>
        <span
          aria-label={`${characters} Unicode characters`}
          className="ml-auto text-xs text-muted-foreground tabular-nums"
        >
          {characters.toLocaleString('en')} chars
        </span>
      </CardFooter>
    </Card>
  );
}
