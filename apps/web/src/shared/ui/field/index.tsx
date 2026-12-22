import type { ReactNode } from 'react';
import { Footnote } from '@/shared/ui/footnote';

type Props = {
  label: string;
  controlId: string;
  hint: string;
  children: ReactNode;
};

export function Field({ label, controlId, hint, children }: Props) {
  return (
    <div className="grid gap-2">
      <label className="text-footnote font-semibold" htmlFor={controlId}>
        {label}
      </label>
      {children}
      <Footnote id={`${controlId}-hint`}>{hint}</Footnote>
    </div>
  );
}
