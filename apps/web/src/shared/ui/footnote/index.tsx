import type { ComponentProps } from 'react';

type Props = ComponentProps<'p'>;

export function Footnote(props: Omit<Props, 'className'>) {
  return <p className="text-footnote text-secondary m-0" {...props} />;
}
