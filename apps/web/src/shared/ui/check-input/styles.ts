import { tv } from '@/shared/ui/tv';

export const checkInput = tv({
  base: 'accent-action m-0',
  variants: {
    type: {
      checkbox: 'size-4.5',
      radio: 'size-4 focus-visible:outline-none',
    },
  },
});
