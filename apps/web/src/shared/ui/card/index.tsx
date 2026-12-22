import { useRender } from '@base-ui/react/use-render';

type Props = useRender.ComponentProps<'section'>;

export function Card({ render, ...rest }: Props) {
  return useRender({
    defaultTagName: 'section',
    render,
    props: {
      ...rest,
      className: 'rounded-card bg-surface shadow-card grid gap-4 p-7',
    },
  });
}
