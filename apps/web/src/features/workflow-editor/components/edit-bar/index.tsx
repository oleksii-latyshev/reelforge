import { Panel } from '@xyflow/react';
import { ToolButton } from '@/shared/ui/tool-button';

type Props = {
  onAdd: () => void;
  onUndo: (() => void) | null;
  onRedo: (() => void) | null;
  onTidyUp: () => void;
};

export function EditBar({ onAdd, onUndo, onRedo, onTidyUp }: Props) {
  return (
    <Panel
      position="top-left"
      className="rounded-list bg-surface shadow-node flex items-center gap-1 p-1"
    >
      <ToolButton tone="strong" onClick={onAdd}>
        Add
      </ToolButton>
      <ToolButton aria-label="Undo" aria-disabled={!onUndo} onClick={() => onUndo?.()}>
        <Turn path="M6 3.5L3 6.5l3 3M3.5 6.5H10a3 3 0 010 6H7" />
      </ToolButton>
      <ToolButton aria-label="Redo" aria-disabled={!onRedo} onClick={() => onRedo?.()}>
        <Turn path="M10 3.5l3 3-3 3M12.5 6.5H6a3 3 0 000 6h3" />
      </ToolButton>
      <ToolButton onClick={onTidyUp}>Tidy up</ToolButton>
    </Panel>
  );
}

function Turn({ path }: { path: string }) {
  return (
    <svg
      className="block size-4"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={path} />
    </svg>
  );
}
