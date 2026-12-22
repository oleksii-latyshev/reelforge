import type { NodeProps } from '@xyflow/react';
import type { NoteNode } from '../canvas/helpers';
import { canvasNote } from '../canvas/styles';

export function CanvasNoteCard({ data, selected }: NodeProps<NoteNode>) {
  const text = data.text.trim();
  return <div className={canvasNote({ empty: !text, selected })}>{text || 'Empty note'}</div>;
}
