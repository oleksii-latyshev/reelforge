import type { Node, NodeProps } from '@xyflow/react';
import type { Note } from './api.js';
import { canvasId, NOTE_SIZE } from './note-edits.js';
import type { StepNode } from './workflow-step.js';

export type NoteNode = Node<{ text: string }, 'note'>;
export type CanvasNode = StepNode | NoteNode;

export function noteNode(note: Note, selected: string | null): NoteNode {
  const id = canvasId(note);
  return {
    id,
    type: 'note',
    position: note.position,
    data: { text: note.text },
    ...NOTE_SIZE,
    measured: NOTE_SIZE,
    connectable: false,
    selected: id === selected,
    ariaLabel: `Note: ${note.text.trim() || 'empty'}`,
  };
}

export function WorkflowNote({ data }: NodeProps<NoteNode>) {
  const text = data.text.trim();
  return (
    <div className="canvas-note" data-empty={!text}>
      {text || 'Empty note'}
    </div>
  );
}
