'use client';

import { SearchIcon } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';

import { Badge } from '@/components/ui/badge';
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from '@/components/ui/combobox';
import { InputGroupAddon } from '@/components/ui/input-group';
import { Kbd } from '@/components/ui/kbd';
import { searchPages } from '@/features/converter/lib/navigation-search';

export default function NavigationSearch() {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState('');
  const items = searchPages(query);

  useEffect(() => {
    function focusSearch(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        inputRef.current?.focus();
      }
    }
    window.addEventListener('keydown', focusSearch);
    return () => window.removeEventListener('keydown', focusSearch);
  }, []);

  return (
    <div role="search" className="w-full min-w-0 flex-1 sm:max-w-sm">
      <Combobox<(typeof items)[number]>
        items={items}
        filter={null}
        modal={false}
        autoHighlight
        value={null}
        inputValue={query}
        itemToStringLabel={(item) => item.label}
        onInputValueChange={(value) => setQuery(value)}
        onValueChange={(item) => {
          if (!item) return;
          setQuery('');
          inputRef.current?.blur();
          router.push(item.href);
        }}
      >
        <ComboboxInput
          ref={inputRef}
          aria-label="Search encodings and converters"
          aria-keyshortcuts="Control+K Meta+K"
          placeholder="Find a font or converter"
          className="h-11 bg-background [&_input]:h-full [&_input]:text-base"
          showTrigger={false}
          showClear
        >
          <InputGroupAddon align="inline-start">
            <SearchIcon aria-hidden="true" />
          </InputGroupAddon>
          <InputGroupAddon
            align="inline-end"
            className="hidden lg:flex"
            aria-hidden="true"
          >
            <Kbd>Ctrl K</Kbd>
          </InputGroupAddon>
        </ComboboxInput>
        <ComboboxContent>
          <ComboboxEmpty>No matching fonts or converters.</ComboboxEmpty>
          <ComboboxList>
            {(item: (typeof items)[number]) => (
              <ComboboxItem
                key={item.href}
                value={item}
                className="min-h-10 text-base"
              >
                <span>{item.label}</span>
                <Badge variant="outline" className="ml-auto">
                  {item.kind}
                </Badge>
              </ComboboxItem>
            )}
          </ComboboxList>
        </ComboboxContent>
      </Combobox>
    </div>
  );
}
