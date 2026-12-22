import { tv } from '@/shared/ui/tv';

export const textButton = tv({
  base: 'rounded-nav inline-flex min-h-11 items-center px-3.5 py-0',
  variants: {
    tone: {
      nav: 'text-ui font-medium text-inherit',
      link: 'text-body text-link font-semibold hover:underline',
    },
  },
  defaultVariants: { tone: 'nav' },
});
