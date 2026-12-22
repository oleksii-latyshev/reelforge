import type { ComponentProps } from 'react';
import type { VariantProps } from 'tailwind-variants';
import { select } from './styles';

type Props = VariantProps<typeof select> & Omit<ComponentProps<'select'>, 'className' | 'size'>;

export function Select({ size, ...rest }: Props) {
  return <select className={select({ size })} {...rest} />;
}
