import type { ComponentProps } from 'react';
import { textArea } from './styles';

type Props = ComponentProps<'textarea'>;

export function TextArea({ className, ...rest }: Props) {
  return <textarea className={textArea({ className })} {...rest} />;
}
