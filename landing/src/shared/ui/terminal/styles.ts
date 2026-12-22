import { tv } from '@/shared/ui/tv';

export const terminal = tv({
  slots: {
    frame: 'rounded-panel bg-night p-terminal text-snow flex flex-col gap-6',
    command:
      'text-terminal leading-terminal m-0 font-mono font-medium wrap-anywhere whitespace-pre-wrap',
  },
});
