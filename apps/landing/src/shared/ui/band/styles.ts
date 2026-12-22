import { tv } from '@/shared/ui/tv';

export const band = tv({
  slots: {
    frame: 'px-gutter py-band relative z-1',
    title: 'font-display text-section m-0 text-balance',
    subtitle: 'text-sub text-soft m-0 pt-4 text-pretty',
  },
  variants: {
    ground: {
      day: { frame: 'bg-paper' },
      night: { frame: 'bg-night tone-night' },
    },
  },
  defaultVariants: { ground: 'day' },
});
