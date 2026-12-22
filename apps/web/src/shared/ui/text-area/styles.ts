import { tv } from '@/shared/ui/tv';

export const textArea = tv({
  base: 'rounded-control border-separator focus-visible:border-action aria-invalid:border-destructive w-full resize-y border-2 px-3.5 py-3 font-sans text-inherit focus-visible:outline-none',
  variants: {
    size: {
      sm: 'text-callout',
      md: 'text-body',
    },
  },
  defaultVariants: { size: 'md' },
});
