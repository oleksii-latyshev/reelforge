import { useAtom } from '@effect/atom-react';
import { type FormEvent, useRef, useState } from 'react';
import type { Draft } from '@/core/api';
import { createBatchAtom } from '@/core/current-job';
import { Button } from '@/shared/ui/button';
import { ErrorText } from '@/shared/ui/error-text';
import { Footnote } from '@/shared/ui/footnote';
import { TextArea } from '@/shared/ui/text-area';
import { parseTopicLines, queuedMessage, queueLabel } from '../../helpers/topic-lines';
import { batchTextAtom, queuedCountAtom } from '../../model/atoms';
import { StartError, WorkflowName } from '../workflow-lines';

type Props = {
  workflowName: string | null;
  cloudNote: string | null;
  problem: string | null;
  workflow: Draft | null;
};

export function BatchForm({ workflowName, cloudNote, problem, workflow }: Props) {
  const [text, setText] = useAtom(batchTextAtom);
  const [queued, setQueued] = useAtom(queuedCountAtom);
  const [creation, createBatch] = useAtom(createBatchAtom);
  const [tried, setTried] = useState(false);
  const field = useRef<HTMLTextAreaElement>(null);
  const lines = parseTopicLines(text);
  const lineProblem = tried ? lines.problem : null;
  const describedBy = ['topics-hint', lineProblem ? 'topics-problem' : null]
    .filter(Boolean)
    .join(' ');

  function submit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    setTried(lines.problem !== null);
    if (lines.problem) {
      field.current?.focus();
      return;
    }
    if (creation.waiting || problem) return;
    setQueued(null);
    createBatch({
      topics: lines.topics,
      workflow,
      onQueued: (count) => {
        setText('');
        setQueued(count);
      },
    });
  }

  return (
    <form className="grid gap-4" onSubmit={submit} noValidate>
      <label className="text-footnote font-semibold" htmlFor="topics">
        Topics
      </label>
      <TextArea
        id="topics"
        ref={field}
        name="topics"
        rows={6}
        required
        value={text}
        placeholder={'Why octopuses have three hearts\nHow tides work'}
        aria-invalid={lineProblem !== null}
        aria-describedby={describedBy}
        onChange={(event) => {
          setText(event.target.value);
          if (queued !== null) setQueued(null);
        }}
      />
      <Footnote id="topics-hint">
        One topic per line, up to 20. Reelforge writes the scripts, draws the scenes and voices them
        {cloudNote ? '.' : ' on this Mac.'} {cloudNote}
      </Footnote>
      <WorkflowName workflowName={workflowName} />
      {lineProblem && <ErrorText id="topics-problem">{lineProblem}</ErrorText>}
      <StartError problem={problem} />
      <p className={queued === null ? 'sr-only' : 'text-callout m-0'} role="status">
        {queued === null ? '' : queuedMessage(queued)}
      </p>
      <Button type="submit" tone="primary" shape="pill" size="lg" aria-disabled={creation.waiting}>
        {creation.waiting ? 'Queuing…' : queueLabel(lines.topics.length)}
      </Button>
    </form>
  );
}
