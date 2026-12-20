import { type FormEvent, useRef, useState } from 'react';

export const TOPIC_MAX_LENGTH = 200;

type Props = {
  topic: string;
  onTopic: (topic: string) => void;
  /** The user's own workflow the video runs; null for the built-in one. */
  workflowName: string | null;
  /** The steps the user moved to the cloud, if any. */
  cloudNote: string | null;
  error: string | null;
  onSubmit: (topic: string) => Promise<void>;
};

export function TopicForm({ topic, onTopic, workflowName, cloudNote, error, onSubmit }: Props) {
  const [submitting, setSubmitting] = useState(false);
  // Mirrors :user-invalid for screen readers: set after a blur or a submit with an empty field.
  const [emptyShown, setEmptyShown] = useState(false);
  const field = useRef<HTMLTextAreaElement>(null);

  async function submit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    const trimmed = topic.trim();
    if (!trimmed) {
      setEmptyShown(true);
      field.current?.focus();
      return;
    }
    if (submitting) return;
    setSubmitting(true);
    try {
      await onSubmit(trimmed);
    } finally {
      setSubmitting(false);
    }
  }

  const describedBy = ['topic-hint', emptyShown ? 'topic-empty' : null].filter(Boolean).join(' ');

  return (
    <form className="card" onSubmit={(event) => void submit(event)} noValidate>
      <label className="subhead" htmlFor="topic">
        Topic
      </label>
      <textarea
        id="topic"
        ref={field}
        name="topic"
        className="field"
        rows={3}
        required
        maxLength={TOPIC_MAX_LENGTH}
        value={topic}
        placeholder="Why octopuses have three hearts"
        aria-invalid={emptyShown}
        aria-describedby={describedBy}
        onChange={(event) => {
          onTopic(event.target.value);
          if (event.target.value.trim()) setEmptyShown(false);
        }}
        onKeyDown={(event) => {
          // Enter submits; Shift+Enter still adds a line break.
          if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
            event.preventDefault();
            event.currentTarget.form?.requestSubmit();
          }
        }}
        onBlur={(event) => {
          if (event.target.matches(':user-invalid')) setEmptyShown(true);
        }}
      />
      <p id="topic-hint" className="footnote">
        One sentence is enough. Reelforge writes the script, draws the scenes and voices them
        {cloudNote ? '.' : ' on this Mac.'} {cloudNote}
      </p>
      {workflowName && <p className="footnote">It runs your workflow “{workflowName}”.</p>}
      {emptyShown && (
        <p id="topic-empty" className="field-error">
          Enter a topic to make a video about.
        </p>
      )}
      {error && (
        <p className="callout-error" role="alert">
          {error}
        </p>
      )}
      <button className="button-primary" type="submit" aria-disabled={submitting}>
        {submitting ? 'Starting…' : 'Generate video'}
      </button>
    </form>
  );
}
