import type { ComponentProps } from 'react';
import type { VariantProps } from 'tailwind-variants';
import { button } from '../button/styles';

type Props = Omit<VariantProps<typeof button>, 'shape'> & ComponentProps<'a'>;

export function ButtonLink({ tone, size, className, children, ...rest }: Props) {
  return (
    <a className={button({ tone, size, shape: 'pill', className })} {...rest}>
      {children}
    </a>
  );
}
