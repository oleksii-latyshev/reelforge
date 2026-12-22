import type { ComponentProps } from 'react';

type Props = Omit<ComponentProps<'p'>, 'className'> & { tone?: 'warning' | undefined };

export function Footnote({ tone, ...rest }: Props) {
  const color = tone ? 'text-destructive' : 'text-secondary';
  return <p className={`text-footnote m-0 ${color}`} {...rest} />;
}
