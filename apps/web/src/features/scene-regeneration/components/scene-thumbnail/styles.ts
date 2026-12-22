import { tv } from '@/shared/ui/tv';

export const thumbnail = tv({
  base: 'rounded-list bg-fill aspect-9/16 w-full object-cover',
  variants: {
    isEditing: { true: 'outline-action outline-3 outline-offset-2' },
  },
});
