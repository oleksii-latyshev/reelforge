import { tv } from '@/shared/ui/tv';

export const button = tv({
  base: 'rounded-control bg-fill focus-visible:outline-action/50 disabled:text-secondary cursor-pointer border-0 font-sans font-semibold focus-visible:outline-3 disabled:cursor-default',
  variants: {
    tone: {
      secondary: 'text-link',
      danger: 'text-destructive',
    },
    size: {
      sm: 'text-footnote narrow:px-2 min-h-9 px-3',
      md: 'text-callout min-h-11 px-4',
    },
  },
  defaultVariants: { tone: 'secondary', size: 'sm' },
});
