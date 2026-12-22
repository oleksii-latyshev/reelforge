import { useEffect, useRef } from 'react';
import './step-panel.css';
import type { Step } from '@/core/api';
import {
  type NodeType,
  type Provider,
  stepName,
  type Workflow,
  type WorkflowNode,
} from '@/core/workflow-draft';
import { TOPIC_MAX_LENGTH } from '@/features/new-video';
import { StepSettings } from '@/features/workflow-editor';
import { formatMemory, formatSeconds } from '@/shared/helpers/format';
import type { Critique } from './critique.js';
import { StepConnections } from './step-connections.js';
import { LoopSetting, loopOutcome } from './step-loop.js';

type Props = {
  workflow: Workflow;
  types: readonly NodeType[];
  node: WorkflowNode;
  /** How the step went in the job on screen; undefined before a run. */
  step: Step | undefined;
  /** What the step answered, if it is a critic that finished. */
  critique?: Critique | undefined;
  /** Why nothing can be changed now, or null when it can. */
  locked: string | null;
  topic: string;
  topicMissing: boolean;
  /** Moves the focus into the panel: it was opened from the keyboard or needs an answer. */
  takeFocus: boolean;
  onTopic: (topic: string) => void;
  /** Sets a param; changes in a row with the same key, as in typing, are one step of Undo. */
  onParam: (name: string, value: string | number, key?: string) => void;
  /** Joins an input, `node.port`, to an output, or frees it with null. */
  onConnect: (to: string, from: string | null) => void;
  /** On a critic: sends its notes back for up to this many rounds, or stops it with null. */
  onLoop: (rounds: number | null) => void;
  onDelete: () => void;
  onClose: () => void;
};

export function StepPanel(props: Props) {
  const { workflow, types, node, step, locked, takeFocus, onParam, onClose } = props;
  const type = types.find((candidate) => candidate.type === node.type);
  const heading = useRef<HTMLHeadingElement>(null);
  const local = type?.providers.filter((provider) => provider.local) ?? [];
  const cloud = type?.providers.filter((provider) => !provider.local) ?? [];
  const choice = { name: node.id, chosen: node.params.provider, locked };
  const onProvider = (id: string) => onParam('provider', id);

  // biome-ignore lint/correctness/useExhaustiveDependencies: a new step takes the focus again.
  useEffect(() => {
    if (takeFocus && node.type !== 'topic') heading.current?.focus();
  }, [takeFocus, node.id]);

  return (
    <section
      className="step-panel"
      aria-labelledby="step-panel-title"
      onKeyDown={(event) => {
        if (event.key === 'Escape') onClose();
      }}
    >
      <div className="step-panel-head">
        <h3 id="step-panel-title" className="title" ref={heading} tabIndex={-1}>
          {stepName(node, types)}
        </h3>
        <button type="button" className="step-panel-close" aria-label="Close" onClick={onClose}>
          ×
        </button>
      </div>
      <p className="footnote">{type?.description}</p>
      {step?.error && <p className="callout-error">{step.error}</p>}
      {props.critique && <CritiqueAnswer critique={props.critique} />}
      {node.type === 'topic' && <TopicField {...props} />}
      {local.length > 0 && (
        <Choices title="This Mac" providers={local} {...choice} onProvider={onProvider} />
      )}
      {cloud.length > 0 && (
        <Choices title="Cloud" providers={cloud} {...choice} onProvider={onProvider} />
      )}
      <StepSettings node={node} type={type} locked={locked !== null} onParam={onParam} />
      {type?.answer && (
        <LoopSetting
          workflow={workflow}
          types={types}
          node={node}
          locked={locked !== null}
          onLoop={props.onLoop}
        />
      )}
      <StepConnections
        workflow={workflow}
        types={types}
        id={node.id}
        locked={locked !== null}
        onConnect={props.onConnect}
      />
      {step && <Measured step={step} />}
      {locked ? (
        <p className="footnote">{locked}</p>
      ) : (
        <button type="button" className="step-panel-delete" onClick={props.onDelete}>
          Delete step
        </button>
      )}
    </section>
  );
}

function CritiqueAnswer({ critique }: { critique: Critique }) {
  const verdict = `${critique.passed ? 'Passes' : 'Below'} the pass score of ${critique.pass_score}.`;
  return (
    <div className="step-panel-field critique">
      <h4 className="subhead">Answer</h4>
      <p className="critique-score">
        <span className="critique-number">{critique.score}</span> of 10
      </p>
      <p className="footnote" data-passed={critique.passed}>
        {verdict} Weakest: scene {critique.weakest_scene}.
      </p>
      {critique.loop && (
        <p className="footnote">
          {loopOutcome(critique.loop)} Scores by round: {critique.loop.scores.join(', ')}.
        </p>
      )}
      <p className="critique-notes">{critique.notes}</p>
    </div>
  );
}

function TopicField({ topic, topicMissing, locked, takeFocus, onTopic }: Props) {
  const field = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (takeFocus) field.current?.focus();
  }, [takeFocus]);
  return (
    <div className="step-panel-field">
      <label className="subhead" htmlFor="step-topic">
        What the video explains
      </label>
      <textarea
        id="step-topic"
        ref={field}
        className="field"
        rows={3}
        maxLength={TOPIC_MAX_LENGTH}
        value={topic}
        readOnly={locked !== null}
        placeholder="Why octopuses have three hearts"
        aria-invalid={topicMissing}
        aria-describedby={topicMissing ? 'step-topic-empty' : undefined}
        onChange={(event) => onTopic(event.target.value)}
      />
      {topicMissing && (
        <p id="step-topic-empty" className="field-error">
          Enter a topic, then press Run.
        </p>
      )}
    </div>
  );
}

type ChoicesProps = {
  title: string;
  providers: readonly Provider[];
  name: string;
  chosen: unknown;
  locked: string | null;
  onProvider: (id: string) => void;
};

function Choices({ title, providers, name, chosen, locked, onProvider }: ChoicesProps) {
  return (
    <fieldset className="choices">
      <legend className="subhead">{title}</legend>
      {providers.map((provider) => (
        <label key={provider.id} className="choice">
          <input
            type="radio"
            name={`provider-${name}`}
            checked={provider.id === chosen}
            disabled={locked !== null || !provider.available}
            onChange={() => onProvider(provider.id)}
          />
          <span>{provider.title}</span>
          <Badge provider={provider} />
          {!provider.available && (
            <span className="choice-note">
              Needs {provider.key}. Add it to .env and restart Reelforge.
            </span>
          )}
        </label>
      ))}
    </fieldset>
  );
}

function Badge({ provider }: { provider: Provider }) {
  if (provider.local) return <span className="badge badge-local">Local</span>;
  if (provider.live) return <span className="badge badge-live">Verified live</span>;
  return <span className="badge">Ready to connect</span>;
}

function Measured({ step }: { step: Step }) {
  if (step.seconds === null && step.peak_memory_mb === null) return null;
  return (
    <dl className="measured">
      {step.seconds !== null && (
        <div>
          <dt>Time</dt>
          <dd>{formatSeconds(step.seconds)}</dd>
        </div>
      )}
      {step.peak_memory_mb !== null && (
        <div>
          <dt>Peak memory</dt>
          <dd>{formatMemory(step.peak_memory_mb)}</dd>
        </div>
      )}
    </dl>
  );
}
