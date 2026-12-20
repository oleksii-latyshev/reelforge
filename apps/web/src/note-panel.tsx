import { useEffect, useRef } from 'react';
import './step-panel.css';
import type { Note } from './api.js';
import { canvasId, NOTE_MAX_LENGTH } from './note-edits.js';

type Props = {
  /** Null while no note is selected. */
  note: Note | null;
  locked: string | null;
  takeFocus: boolean;
  onText: (id: string, text: string) => void;
  /** With the note's id on the canvas. */
  onDelete: (id: string) => void;
  onClose: () => void;
};

export function NotePanel({ note, locked, takeFocus, onText, onDelete, onClose }: Props) {
  const field = useRef<HTMLTextAreaElement>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: a new note takes the focus again.
  useEffect(() => {
    if (takeFocus) field.current?.focus();
  }, [takeFocus, note?.id]);
  if (!note) return null;
  return (
    <section
      className="step-panel"
      aria-labelledby="step-panel-title"
      onKeyDown={(event) => {
        if (event.key === 'Escape') onClose();
      }}
    >
      <div className="step-panel-head">
        <h3 id="step-panel-title" className="title">
          Note
        </h3>
        <button type="button" className="step-panel-close" aria-label="Close" onClick={onClose}>
          ×
        </button>
      </div>
      <div className="step-panel-field">
        <label className="subhead" htmlFor="note-text">
          Text
        </label>
        <textarea
          id="note-text"
          ref={field}
          className="field"
          rows={6}
          maxLength={NOTE_MAX_LENGTH}
          value={note.text}
          readOnly={locked !== null}
          aria-describedby="note-hint"
          onChange={(event) => onText(note.id, event.target.value)}
        />
        <p id="note-hint" className="footnote">
          For people who read the workflow. It changes nothing in a run.
        </p>
      </div>
      {locked ? (
        <p className="footnote">{locked}</p>
      ) : (
        <button
          type="button"
          className="step-panel-delete"
          onClick={() => onDelete(canvasId(note))}
        >
          Delete note
        </button>
      )}
    </section>
  );
}
