import type { ComponentProps } from 'react';
import type { VariantProps } from 'tailwind-variants';
import { textArea } from './styles';

type Props = VariantProps<typeof textArea> & Omit<ComponentProps<'textarea'>, 'size'>;

export function TextArea({ size, className, ...rest }: Props) {
  return <textarea className={textArea({ size, className })} {...rest} />;
}
