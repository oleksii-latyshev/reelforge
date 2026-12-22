import { Button as BaseButton } from '@base-ui/react/button';
import type { VariantProps } from 'tailwind-variants';
import { toolButton } from './styles';

type Props = VariantProps<typeof toolButton> & Omit<BaseButton.Props, 'className' | 'render'>;

export function ToolButton({ size, tone, ...rest }: Props) {
  return <BaseButton type="button" className={toolButton({ size, tone })} {...rest} />;
}
