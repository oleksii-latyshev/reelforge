import { tv } from '@/shared/ui/tv';

export const pill = tv({
  base: 'text-paper concealed:hidden inline-flex items-center justify-center py-0 font-semibold transition-transform active:scale-97',
  variants: {
    tone: {
      action: 'bg-blue hover:bg-blue-hover',
      quiet: 'bg-frost hover:bg-frost-strong plain:bg-graphite',
    },
    size: {
      regular: 'rounded-panel text-ui min-h-11 px-5',
      big: 'rounded-big text-body min-h-13 px-7',
    },
  },
  defaultVariants: { tone: 'action', size: 'regular' },
});
