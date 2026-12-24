import type { ComponentProps } from 'react';

type Props = Omit<ComponentProps<'div'>, 'className'>;

export function CanvasFrame(props: Props) {
  return (
    <div
      className="bg-ground border-separator container-canvas h-canvas rounded-card focus-visible:outline-action/50 fullscreen:rounded-none fullscreen:border-0 relative col-span-full overflow-clip border focus-visible:outline-3 focus-visible:outline-offset-2"
      {...props}
    />
  );
}
