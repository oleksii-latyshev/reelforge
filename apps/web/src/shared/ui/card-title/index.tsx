import type { ComponentProps } from 'react';

export function CardTitle({ children, ...rest }: Omit<ComponentProps<'h2'>, 'className'>) {
  return (
    <h2 className="text-title m-0 font-semibold" {...rest}>
      {children}
    </h2>
  );
}
