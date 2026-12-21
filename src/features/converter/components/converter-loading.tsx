import { Card, CardContent } from '@/components/ui/card';
import { Item, ItemContent } from '@/components/ui/item';
import { Skeleton } from '@/components/ui/skeleton';

export default function ConverterLoading({
  view = 'converter',
}: {
  view?: 'converter' | 'catalog';
}) {
  return (
    <main
      className="mx-auto w-full max-w-6xl px-4 py-4 sm:px-6 sm:py-6"
      aria-busy="true"
      aria-label="Loading"
    >
      <div aria-hidden="true" className="flex flex-col gap-4">
        <header className="flex flex-col gap-1.5">
          <Skeleton className="h-5 w-28" />
          <Skeleton className="h-8 w-3/4 max-w-md sm:h-9" />
          <Skeleton className="h-6 w-2/3 max-w-xs" />
        </header>
        {view === 'catalog' ? (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {Array.from({ length: 6 }, (_, index) => (
              <Item key={index} variant="outline" className="bg-card">
                <ItemContent>
                  <Skeleton className="h-5 w-1/3" />
                  <Skeleton className="h-5 w-2/3" />
                </ItemContent>
              </Item>
            ))}
          </div>
        ) : (
          <Card size="sm">
            <CardContent className="grid gap-3">
              <div className="grid w-full max-w-sm grid-cols-2 gap-3">
                {[0, 1].map((column) => (
                  <div key={column} className="flex flex-col gap-2">
                    <Skeleton className="h-6 w-12" />
                    <Skeleton className="h-10" />
                  </div>
                ))}
              </div>
              <div className="grid gap-3 md:grid-cols-2">
                {[0, 1].map((column) => (
                  <div key={column} className="flex flex-col gap-2">
                    <Skeleton className="h-6 w-24" />
                    <Skeleton className="h-(--editor-pane-height)" />
                  </div>
                ))}
              </div>
              <div className="flex flex-wrap gap-2">
                {[0, 1, 2, 3].map((action) => (
                  <Skeleton key={action} className="h-11 w-16" />
                ))}
              </div>
              <div className="min-h-6" />
            </CardContent>
          </Card>
        )}
      </div>
    </main>
  );
}
