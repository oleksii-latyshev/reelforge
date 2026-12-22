import type { ComponentProps } from 'react';

type Props = ComponentProps<'p'>;

export function ErrorText(props: Omit<Props, 'className'>) {
  return <p className="error-mark text-callout text-destructive m-0" {...props} />;
}
