import { tv } from '@/shared/ui/tv';

export const still = tv({
  base: 'plain:rounded-card plain:block plain:h-auto hidden',
  variants: {
    size: { card: 'plain:w-still max-w-full', full: 'plain:w-full max-w-full' },
  },
  defaultVariants: { size: 'card' },
});
