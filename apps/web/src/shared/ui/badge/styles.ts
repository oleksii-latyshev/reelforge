import { tv } from '@/shared/ui/tv';

export const badge = tv({
  base: 'rounded-badge text-micro px-1.5 py-0.5 font-semibold',
  variants: {
    tone: {
      neutral: 'bg-badge-fill text-badge',
      good: 'bg-local-fill text-local',
      info: 'bg-live-fill text-link',
    },
  },
});
