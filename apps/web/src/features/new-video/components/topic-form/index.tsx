import { useAtom } from '@effect/atom-react';
import { type FormEvent, type KeyboardEvent, useRef, useState } from 'react';
import type { Draft } from '@/core/api';
import { createJobAtom, TOPIC_MAX_LENGTH } from '@/core/current-job';
import { Button } from '@/shared/ui/button';
import { ErrorText } from '@/shared/ui/error-text';
import { TextArea } from '@/shared/ui/text-area';
import { StartError, WorkflowName } from '../workflow-lines';

export type TopicFormProps = {
  topic: string;
  onTopic: (topic: string) => void;
  workflowName: string | null;
  cloudNote: string | null;
  problem: string | null;
  workflow: Draft | null;
  onStarted: () => void;
};

function submitOnEnter(event: KeyboardEvent<HTMLTextAreaElement>): void {
  if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return;
  event.preventDefault();
  event.currentTarget.form?.requestSubmit();
}

export function TopicForm(props: TopicFormProps) {
  const { topic, onTopic, workflowName, cloudNote, problem, workflow, onStarted } = props;
  const [creation, create] = useAtom(createJobAtom);
  const [emptyShown, setEmptyShown] = useState(false);
  const field = useRef<HTMLTextAreaElement>(null);
  const describedBy = ['topic-hint', emptyShown ? 'topic-empty' : null].filter(Boolean).join(' ');

  function submit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    const trimmed = topic.trim();
    if (!trimmed) {
      setEmptyShown(true);
      field.current?.focus();
      return;
    }
    if (creation.waiting || problem) return;
    create({ topic: trimmed, workflow, onCreated: onStarted });
  }

  return (
    <form className="grid gap-4" onSubmit={submit} noValidate>
      <label className="text-footnote font-semibold" htmlFor="topic">
        Topic
      </label>
      <TextArea
        id="topic"
        ref={field}
        name="topic"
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
        onKeyDown={submitOnEnter}
        onBlur={(event) => {
          if (event.target.matches(':user-invalid')) setEmptyShown(true);
        }}
      />
      <p id="topic-hint" className="text-footnote text-secondary m-0">
        One sentence is enough. Reelforge writes the script, draws the scenes and voices them
        {cloudNote ? '.' : ' on this Mac.'} {cloudNote}
      </p>
      <WorkflowName workflowName={workflowName} />
      {emptyShown && <ErrorText id="topic-empty">Enter a topic to make a video about.</ErrorText>}
      <StartError problem={problem} />
      <Button type="submit" tone="primary" shape="pill" size="lg" aria-disabled={creation.waiting}>
        {creation.waiting ? 'Starting…' : 'Generate video'}
      </Button>
    </form>
  );
}
