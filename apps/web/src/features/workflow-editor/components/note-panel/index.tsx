import { useEffect, useRef } from 'react';
import { NOTE_MAX_LENGTH, type Note } from '@/core/workflow-draft';
import { Button } from '@/shared/ui/button';
import { Field } from '@/shared/ui/field';
import { Footnote } from '@/shared/ui/footnote';
import { TextArea } from '@/shared/ui/text-area';
import { SidePanel } from '../side-panel';

type Props = {
  note: Note;
  locked: string | null;
  takeFocus: boolean;
  onText: (text: string) => void;
  onDelete: () => void;
  onClose: () => void;
};

export function NotePanel({ note, locked, takeFocus, onText, onDelete, onClose }: Props) {
  const field = useRef<HTMLTextAreaElement>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: a new note takes the focus again.
  useEffect(() => {
    if (takeFocus) field.current?.focus();
  }, [takeFocus, note.id]);
  return (
    <SidePanel title="Note" onClose={onClose}>
      <Field
        label="Text"
        controlId="note-text"
        hint="For people who read the workflow. It changes nothing in a run."
      >
        <TextArea
          id="note-text"
          ref={field}
          size="sm"
          rows={6}
          maxLength={NOTE_MAX_LENGTH}
          value={note.text}
          readOnly={locked !== null}
          aria-describedby="note-text-hint"
          onChange={(event) => onText(event.target.value)}
        />
      </Field>
      {locked ? (
        <Footnote>{locked}</Footnote>
      ) : (
        <Button tone="danger" onClick={onDelete}>
          Delete note
        </Button>
      )}
    </SidePanel>
  );
}
