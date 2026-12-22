import { useAtom, useAtomValue } from '@effect/atom-react';
import { type FormEvent, type KeyboardEvent, useRef, useState } from 'react';
import type { Draft } from '@/core/api';
import { createJobAtom, noticeAtom } from '@/core/current-job';
import { Button } from '@/shared/ui/button';
import { Card } from '@/shared/ui/card';
import { ErrorText } from '@/shared/ui/error-text';
import { TextArea } from '@/shared/ui/text-area';

export const TOPIC_MAX_LENGTH = 200;

type Props = {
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

export function TopicForm(props: Props) {
  const { topic, onTopic, workflowName, cloudNote, problem, workflow, onStarted } = props;
  const [creation, create] = useAtom(createJobAtom);
  const notice = useAtomValue(noticeAtom);
  const [emptyShown, setEmptyShown] = useState(false);
  const field = useRef<HTMLTextAreaElement>(null);
  const error = problem
    ? `The workflow cannot run yet: ${problem} Open Workflow to fix it.`
    : notice;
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
    <Card render={<form onSubmit={submit} noValidate />}>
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
      {workflowName && (
        <p className="text-footnote text-secondary m-0">It runs your workflow “{workflowName}”.</p>
      )}
      {emptyShown && <ErrorText id="topic-empty">Enter a topic to make a video about.</ErrorText>}
      {error && <ErrorText role="alert">{error}</ErrorText>}
      <Button type="submit" tone="primary" shape="pill" size="lg" aria-disabled={creation.waiting}>
        {creation.waiting ? 'Starting…' : 'Generate video'}
      </Button>
    </Card>
  );
}
