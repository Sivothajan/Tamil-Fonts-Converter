import Link from 'next/link';

import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Item, ItemContent, ItemTitle } from '@/components/ui/item';
import EncodingBreadcrumb from '@/features/converter/components/encoding-breadcrumb';
import {
  availableFonts,
  type fontFamilyMap,
} from '@/features/converter/lib/font-families';
import { conversionHref } from '@/features/converter/lib/font-routes';
import { getPriorityConversion } from '@/features/converter/lib/priority-conversions';

export default function ConversionDirectory({
  fontName,
}: {
  fontName: keyof typeof fontFamilyMap;
}) {
  const otherFonts = availableFonts.filter((font) => font !== fontName);
  const sources =
    fontName === 'Unicode' ? ['Thanglish' as const, ...otherFonts] : otherFonts;
  const directions = [
    {
      title: `From ${fontName}`,
      pairs: otherFonts.map((to) => ({ from: fontName, to })),
    },
    {
      title: `To ${fontName}`,
      pairs: sources.map((from) => ({ from, to: fontName })),
    },
  ];

  return (
    <main
      className="mx-auto flex w-full max-w-6xl flex-col gap-5 px-4 py-5 sm:px-6
        sm:py-6"
    >
      <header className="flex flex-col gap-3">
        <EncodingBreadcrumb current={fontName} />
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
          {fontName} font converters
        </h1>
        <p className="text-muted-foreground">Choose the conversion you want.</p>
      </header>
      <div className="grid gap-4 md:grid-cols-2">
        {directions.map(({ title, pairs }) => (
          <Card key={title}>
            <CardHeader>
              <CardTitle>
                <h2>{title}</h2>
              </CardTitle>
            </CardHeader>
            <CardContent>
              <ul className="grid gap-2 sm:grid-cols-2">
                {pairs.map(({ from, to }) => (
                  <li key={conversionHref(from, to)}>
                    <Item
                      variant="outline"
                      size="xs"
                      render={
                        <Link
                          href={conversionHref(from, to)}
                          prefetch={false}
                        />
                      }
                    >
                      <ItemContent>
                        <ItemTitle className="line-clamp-none text-base">
                          {getPriorityConversion({ from, to }) && 'Convert '}
                          {from} to {to}
                        </ItemTitle>
                      </ItemContent>
                    </Item>
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>
        ))}
      </div>
    </main>
  );
}
