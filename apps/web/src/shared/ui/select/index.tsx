import type { ComponentProps } from 'react';

type Props = Omit<ComponentProps<'select'>, 'className'>;

export function Select(props: Props) {
  return (
    <select
      className="rounded-control border-separator focus-visible:border-action aria-invalid:border-destructive text-callout box-border w-full border-2 px-3.5 py-3 font-sans text-inherit focus-visible:outline-none"
      {...props}
    />
  );
}
