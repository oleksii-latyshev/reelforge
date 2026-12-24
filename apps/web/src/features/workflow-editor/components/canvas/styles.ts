import { tv } from '@/shared/ui/tv';

export const canvasStep = tv({
  slots: {
    box: 'rounded-list bg-surface box-border grid h-full content-center gap-1 px-3 py-2.5',
    name: 'text-callout flex items-center gap-2 font-semibold',
    line: 'text-caption text-secondary truncate',
    run: 'text-caption flex items-center gap-1.5 truncate tabular-nums',
    dot: 'bg-separator size-2 rounded-full',
  },
  variants: {
    frame: {
      plain: { box: 'shadow-node' },
      needs: { box: 'shadow-node-needs' },
      unused: { box: 'shadow-none' },
      running: { box: 'shadow-node-running' },
      failed: { box: 'shadow-node-failed' },
      selected: { box: 'shadow-node-selected' },
    },
    unused: { true: { box: 'outline-edge outline-1 outline-dashed' } },
    status: {
      idle: { run: 'text-secondary' },
      done: { run: 'text-secondary', dot: 'bg-done' },
      running: {
        run: 'text-link',
        dot: 'bg-action animate-step-pulse motion-reduce:animate-none',
      },
      failed: { run: 'text-destructive', dot: 'bg-destructive' },
    },
  },
});

export const canvasNote = tv({
  base: 'rounded-badge bg-note text-footnote leading-note box-border h-full overflow-hidden px-3 py-2.5 wrap-anywhere whitespace-pre-wrap',
  variants: {
    empty: { true: 'text-secondary' },
    selected: { true: 'shadow-note-selected', false: 'shadow-note' },
  },
});

export const port = tv({
  base: 'border-surface bg-edge hover:bg-action handle-joining:bg-action size-2.5 rounded-full border-2 border-solid after:absolute after:-inset-2.25 after:rounded-full',
  variants: {
    connectable: { true: 'visible', false: 'invisible' },
  },
});

export const arrowLabel = tv({
  base: 'text-caption pointer-events-none absolute font-medium whitespace-nowrap',
  variants: {
    place: {
      above: 'bg-ground leading-none',
      across: 'bg-surface shadow-arrow-label rounded-full px-1.5 py-0.5',
    },
  },
});
