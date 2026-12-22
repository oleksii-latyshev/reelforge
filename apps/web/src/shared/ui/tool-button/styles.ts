import { tv } from '@/shared/ui/tv';

export const toolButton = tv({
  base: 'focus-visible:outline-action/50 not-aria-disabled:hover:bg-fill aria-disabled:text-disabled cursor-pointer border-0 bg-transparent font-sans focus-visible:outline-3 aria-disabled:cursor-default',
  variants: {
    size: {
      bar: 'rounded-control text-callout h-9 min-w-9 px-2.5',
      mini: 'text-callout size-6 rounded-full p-0 leading-none',
    },
    tone: {
      plain: 'text-label',
      accent: 'text-link',
      strong: 'text-link font-semibold',
    },
  },
  defaultVariants: { size: 'bar', tone: 'plain' },
});
