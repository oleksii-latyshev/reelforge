import { tv } from '@/shared/ui/tv';

export const select = tv({
  base: 'rounded-control border-separator aria-invalid:border-destructive font-sans text-inherit',
  variants: {
    size: {
      md: 'focus-visible:border-action text-callout box-border w-full border-2 px-3.5 py-3 focus-visible:outline-none',
      sm: 'bg-surface text-footnote focus-visible:outline-action/50 min-h-9 border px-2 focus-visible:outline-3',
    },
  },
  defaultVariants: { size: 'md' },
});
