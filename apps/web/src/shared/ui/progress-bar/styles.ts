import { tv } from '@/shared/ui/tv';

export const progressBar = tv({
  base: 'bg-separator progress-track:bg-transparent progress-fill:rounded-full progress-fill:transition-width progress-fill-moz:rounded-full progress-fill-moz:transition-width indeterminate:progress-fill:animate-progress-indeterminate indeterminate:progress-fill-moz:animate-progress-indeterminate motion-reduce:indeterminate:progress-fill:animate-progress-indeterminate-slow motion-reduce:indeterminate:progress-fill-moz:animate-progress-indeterminate-slow @container h-1.5 w-full appearance-none overflow-clip rounded-full border-0',
  variants: {
    tone: {
      active: 'progress-fill:bg-action progress-fill-moz:bg-action',
      done: 'progress-fill:bg-done progress-fill-moz:bg-done',
      failed: 'progress-fill:bg-destructive progress-fill-moz:bg-destructive',
    },
  },
  defaultVariants: { tone: 'active' },
});
