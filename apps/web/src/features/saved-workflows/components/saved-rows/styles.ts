import { tv } from '@/shared/ui/tv';

export const row = tv({
  slots: {
    item: 'text-callout not-last:border-separator box-border flex min-h-14 flex-wrap items-center justify-between gap-2 px-3 py-2.5 not-last:border-b',
    name: 'min-w-0 flex-1 basis-40 wrap-anywhere',
    note: 'text-footnote text-secondary block',
    buttons: 'flex flex-wrap gap-1',
  },
});
