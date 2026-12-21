import { ChevronRightIcon } from 'lucide-react';
import Link from 'next/link';

import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemTitle,
} from '@/components/ui/item';
import { availableFonts } from '@/features/converter/lib/font-families';
import { fontHref } from '@/features/converter/lib/font-routes';

export default function EncodingDirectory() {
  return (
    <main
      className="mx-auto flex w-full max-w-6xl flex-col gap-5 px-4 py-5 sm:px-6
        sm:py-6"
    >
      <header className="flex flex-col gap-2">
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
          Tamil Fonts Converter
        </h1>
        <p className="text-muted-foreground">
          Pick a font to find out what you can convert it to.
        </p>
      </header>
      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {availableFonts.map((font) => (
          <li key={font}>
            <Item
              variant="outline"
              className="bg-card"
              render={<Link href={fontHref(font)} prefetch={false} />}
            >
              <ItemContent>
                <ItemTitle className="text-base">{font}</ItemTitle>
                <ItemDescription>Convert to or from {font}</ItemDescription>
              </ItemContent>
              <ItemActions>
                <ChevronRightIcon
                  aria-hidden="true"
                  className="text-muted-foreground"
                />
              </ItemActions>
            </Item>
          </li>
        ))}
      </ul>
    </main>
  );
}
