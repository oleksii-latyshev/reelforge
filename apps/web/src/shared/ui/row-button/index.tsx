import { Button as BaseButton } from '@base-ui/react/button';
import type { ReactNode } from 'react';

type Props = {
  icon: ReactNode;
  title: string;
  note: string;
  onClick: () => void;
};

export function RowButton({ icon, title, note, onClick }: Props) {
  return (
    <BaseButton
      type="button"
      className="rounded-list border-separator bg-surface hover:bg-ground text-footnote text-label focus-visible:outline-action/50 box-border flex cursor-pointer items-start gap-2.5 border px-3 py-2.5 text-start font-sans font-semibold focus-visible:outline-3"
      onClick={onClick}
    >
      {icon}
      <span>
        {title}
        <span className="text-caption text-secondary block font-normal wrap-anywhere">{note}</span>
      </span>
    </BaseButton>
  );
}
