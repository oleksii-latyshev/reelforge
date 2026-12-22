import { type ReactNode, type Ref, useId } from 'react';
import { CloseButton } from '@/shared/ui/close-button';

type Props = {
  title: string;
  titleRef?: Ref<HTMLHeadingElement>;
  onClose: () => void;
  children: ReactNode;
};

export function SidePanel({ title, titleRef, onClose, children }: Props) {
  const titleId = useId();
  return (
    <section
      className="bg-surface border-separator canvas-narrow:top-auto canvas-narrow:max-h-3/5 canvas-narrow:w-full canvas-narrow:rounded-t-card canvas-narrow:border-s-0 canvas-narrow:shadow-sheet absolute inset-y-0 end-0 z-6 box-border grid w-80 content-start gap-4 overflow-y-auto border-0 border-s border-solid p-5"
      aria-labelledby={titleId}
      onKeyDown={(event) => {
        if (event.key === 'Escape') onClose();
      }}
    >
      <div className="flex items-center justify-between">
        <h3
          id={titleId}
          className="text-title m-0 font-semibold focus:outline-none"
          ref={titleRef}
          tabIndex={titleRef ? -1 : undefined}
        >
          {title}
        </h3>
        <CloseButton label="Close" onClick={onClose} />
      </div>
      {children}
    </section>
  );
}
