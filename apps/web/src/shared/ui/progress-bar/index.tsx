import type { ComponentProps } from 'react';
import type { VariantProps } from 'tailwind-variants';
import { progressBar } from './styles';

type Props = VariantProps<typeof progressBar> &
  Omit<ComponentProps<'progress'>, 'className' | 'value' | 'max'> & {
    value: number | null;
  };

export function ProgressBar({ tone, value, ...rest }: Props) {
  return (
    <progress
      className={progressBar({ tone })}
      max={1}
      {...(value === null ? {} : { value })}
      {...rest}
    />
  );
}
