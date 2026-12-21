import { Input as BaseInput } from '@base-ui/react/input';
import { textInput } from './styles';

type Props = Omit<BaseInput.Props, 'className' | 'render'> & { className?: string };

export function TextInput({ className, ...rest }: Props) {
  return <BaseInput className={textInput({ className })} {...rest} />;
}
