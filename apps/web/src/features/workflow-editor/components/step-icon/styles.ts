import { tv } from '@/shared/ui/tv';

export const stepIcon = tv({
  base: 'rounded-small grid size-6 flex-none place-items-center',
  variants: {
    tone: {
      start: 'bg-tint-start text-ink-start',
      story: 'bg-tint-story text-ink-story',
      picture: 'bg-tint-picture text-ink-picture',
      sound: 'bg-tint-sound text-ink-sound',
      video: 'bg-tint-video text-ink-video',
    },
  },
});
