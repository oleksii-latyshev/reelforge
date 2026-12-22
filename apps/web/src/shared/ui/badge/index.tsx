import type { ReactNode } from 'react';
import type { VariantProps } from 'tailwind-variants';
import { badge } from './styles';

type Props = Required<VariantProps<typeof badge>> & { children: ReactNode };

export function Badge({ tone, children }: Props) {
  return <span className={badge({ tone })}>{children}</span>;
}
