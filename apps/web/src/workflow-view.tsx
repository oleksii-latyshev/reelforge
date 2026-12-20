import { type KeyboardEvent, useState } from 'react';
import { isFinal, type Job, type Workflow } from './api.js';
import { JobProblem } from './job-problem.js';
import { describeJob } from './job-state.js';
import { StepPanel } from './step-panel.js';
import type { LoadedWorkflow } from './use-workflow.js';
import { WorkflowCanvas } from './workflow-canvas.js';

type Props = {
  /** The job to follow, or null to show the workflow a new video runs. */
  job: Job | null;
  loaded: LoadedWorkflow | null;
  error: string | null;
  notice: string | null;
  topic: string;
  /** The workflow on screen differs from what the job ran. */
  changed: boolean;
  note: string | null;
  onTopic: (topic: string) => void;
  onProvider: (nodeId: string, provider: string) => void;
  onDiscard: () => void;
  onRun: () => Promise<void>;
  onRetry: () => void;
  onNewVideo: () => void;
};

export function WorkflowView(props: Props) {
  const { job, loaded, error, notice, changed, note } = props;
  const problemJob = changed ? null : job;

  return (
    <section className="workflow" aria-labelledby="workflow-title">
      <div className="workflow-header">
        <h2 id="workflow-title" className="title">
          {loaded?.workflow.name ?? 'Workflow'}
        </h2>
        <p className="callout" role="status">
          {describeView(job, changed)}
        </p>
        {note && <p className="footnote">{note}</p>}
        <JobProblem
          job={problemJob}
          notice={notice}
          onRetry={props.onRetry}
          onNewVideo={props.onNewVideo}
        />
      </div>
      {error && (
        <p className="callout-error" role="alert">
          {error}
        </p>
      )}
      {loaded && <Editor key={job?.id ?? 'new'} {...props} loaded={loaded} />}
      {!loaded && !error && <div className="canvas" />}
    </section>
  );
}

function describeView(job: Job | null, changed: boolean): string {
  if (job && !changed) return describeJob(job);
  if (changed) return 'Changed. Press Run to make a new video with it.';
  return 'The steps every new video runs. Select one to change its model.';
}

function Editor(props: Props & { loaded: LoadedWorkflow }) {
  const { job, loaded, topic, changed } = props;
  const { workflow, types } = loaded;
  const [selected, setSelected] = useState<string | null>(null);
  const [takeFocus, setTakeFocus] = useState(false);
  const [topicMissing, setTopicMissing] = useState(false);
  const [starting, setStarting] = useState(false);
  // Times measured with other models would be wrong on a changed workflow.
  const steps = job && !changed ? job.steps : [];
  const node = workflow.nodes.find((candidate) => candidate.id === selected);
  const running = job !== null && !isFinal(job.status);

  async function run(): Promise<void> {
    if (starting) return;
    const topicNode = firstTopic(workflow);
    if (!topic.trim() && topicNode) {
      setTopicMissing(true);
      setTakeFocus(true);
      setSelected(topicNode);
      return;
    }
    setStarting(true);
    try {
      await props.onRun();
    } finally {
      setStarting(false);
    }
  }

  function select(id: string | null): void {
    setSelected(id);
    if (id === null) setTakeFocus(false);
  }

  function noteKeyboard(event: KeyboardEvent<HTMLDivElement>): void {
    const onStep = event.target instanceof Element && event.target.matches('.react-flow__node');
    if (onStep) setTakeFocus(event.key === 'Enter' || event.key === ' ');
  }

  function close(): void {
    const opened = selected;
    select(null);
    if (takeFocus && opened) {
      document.querySelector<HTMLElement>(`.react-flow__node[data-id="${opened}"]`)?.focus();
    }
  }

  return (
    <>
      {!running && (changed || job?.status !== 'failed') && (
        <div className="actions">
          <button
            type="button"
            className="button-primary"
            aria-disabled={starting}
            onClick={() => void run()}
          >
            {starting ? 'Starting…' : runLabel(job, changed)}
          </button>
          {changed && (
            <button type="button" className="button-secondary" onClick={props.onDiscard}>
              Undo changes
            </button>
          )}
        </div>
      )}
      <div
        className="canvas"
        onKeyDownCapture={noteKeyboard}
        onPointerDownCapture={() => setTakeFocus(false)}
      >
        <WorkflowCanvas
          workflow={workflow}
          types={types}
          steps={steps}
          selected={selected}
          onSelect={select}
        />
        {node && (
          <StepPanel
            node={node}
            type={types.find((type) => type.type === node.type)}
            step={steps.find((step) => step.name === node.id)}
            locked={running ? 'Wait until this video is finished to change the steps.' : null}
            topic={topic}
            topicMissing={topicMissing && !topic.trim()}
            takeFocus={takeFocus}
            onTopic={props.onTopic}
            onProvider={(provider) => props.onProvider(node.id, provider)}
            onClose={close}
          />
        )}
      </div>
    </>
  );
}

function firstTopic(workflow: Workflow): string | undefined {
  return workflow.nodes.find((node) => node.type === 'topic')?.id;
}

function runLabel(job: Job | null, changed: boolean): string {
  return job && !changed ? 'Run again' : 'Run';
}
