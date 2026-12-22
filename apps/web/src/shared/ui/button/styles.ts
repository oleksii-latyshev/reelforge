import { tv } from '@/shared/ui/tv';

export const button = tv({
  base: 'focus-visible:outline-action/50 cursor-pointer border-0 font-sans font-semibold focus-visible:outline-3',
  variants: {
    tone: {
      primary: 'bg-action text-white',
      secondary: 'bg-fill text-link',
      danger: 'bg-fill text-destructive',
    },
    shape: {
      rounded: 'rounded-control disabled:text-secondary disabled:cursor-default',
      pill: 'inline-flex items-center justify-center justify-self-start rounded-full px-5.5 no-underline focus-visible:outline-offset-2 disabled:cursor-progress disabled:opacity-60 aria-disabled:cursor-progress aria-disabled:opacity-60',
    },
    size: {
      sm: 'min-h-9',
      md: 'min-h-11',
      lg: 'min-h-12',
    },
  },
  compoundVariants: [
    { shape: 'rounded', size: 'sm', class: 'text-footnote narrow:px-2 px-3' },
    { shape: 'rounded', size: 'md', class: 'text-callout px-4' },
    { shape: 'pill', size: 'sm', class: 'text-callout' },
    { shape: 'pill', size: 'md', class: 'text-body' },
    { shape: 'pill', size: 'lg', class: 'text-body' },
  ],
  defaultVariants: { tone: 'secondary', shape: 'rounded', size: 'sm' },
});
