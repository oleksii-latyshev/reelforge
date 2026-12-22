import { tv } from '@/shared/ui/tv';

export const chapter = tv({
  slots: {
    frame:
      'live:data-away:invisible tall:top-19 tall:right-6 tall:left-6 tall:w-auto tall:translate-none tall:gap-3.5 plain:static plain:mx-auto plain:my-0 plain:w-chapter-plain plain:translate-none plain:items-start plain:py-14 plain:text-left pointer-events-none absolute z-2 flex transform-(--shift) flex-col gap-5 opacity-(--shown)',
    lede: 'max-w-lede text-lede text-soft m-0 text-pretty',
    title: 'font-display text-section m-0 max-w-full text-balance',
  },
  variants: {
    place: {
      left: { frame: 'left-gutter w-chapter top-1/2 -translate-y-1/2' },
      mid: {
        frame:
          'top-mid-top w-chapter-mid tall:items-start tall:text-left left-1/2 -translate-x-1/2 items-center text-center',
      },
    },
  },
  defaultVariants: { place: 'left' },
});
