import type { ComponentProps } from 'react';
import { checkInput } from './styles';

type Props = Omit<ComponentProps<'input'>, 'className' | 'type'> & { type: 'checkbox' | 'radio' };

export function CheckInput({ type, ...rest }: Props) {
  return <input className={checkInput({ type })} type={type} {...rest} />;
}
