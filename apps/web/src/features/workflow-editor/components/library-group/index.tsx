import type { ReactNode } from 'react';

type Props = { title: string; children: ReactNode };

export function LibraryGroup({ title, children }: Props) {
  return (
    <div className="grid gap-1">
      <h4 className="text-footnote m-0 mb-1 font-semibold">{title}</h4>
      {children}
    </div>
  );
}
