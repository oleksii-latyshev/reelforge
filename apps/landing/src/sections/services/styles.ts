import { tv } from '@/shared/ui/tv';

export const part = tv({
  slots: {
    frame: 'rounded-card bg-card data-lit:tone-lit p-5 transition-colors duration-400',
    name: 'text-sub block tracking-tight',
    tech: 'text-small text-soft',
  },
  variants: {
    area: {
      web: { frame: 'area-web stacked:self-stretch' },
      agent: { frame: 'area-agent stacked:self-stretch' },
      api: { frame: 'area-api' },
      queue: { frame: 'area-queue' },
      worker: { frame: 'area-worker' },
      rack: { frame: 'group/rack area-rack' },
    },
  },
});

export const wireArea = tv({
  base: 'group/wire data-back:flow-back h-full w-full overflow-visible fill-none',
  variants: { area: { ask: 'area-ask', save: 'area-save', take: 'area-take', run: 'area-run' } },
});
