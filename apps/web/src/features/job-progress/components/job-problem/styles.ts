import { tv } from '@/shared/ui/tv';

export const jobProblem = tv({
  slots: {
    block: 'grid gap-4',
    hint: 'text-callout m-0',
  },
  variants: {
    place: {
      card: {},
      canvas: { block: 'mt-3', hint: 'mb-1' },
    },
  },
});
