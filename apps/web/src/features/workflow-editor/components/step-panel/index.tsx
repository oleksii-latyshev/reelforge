import { type ReactNode, useEffect, useRef } from 'react';
import type { Step } from '@/core/api';
import { type NodeType, stepName, type Workflow, type WorkflowNode } from '@/core/workflow-draft';
import { Button } from '@/shared/ui/button';
import { ErrorText } from '@/shared/ui/error-text';
import { Footnote } from '@/shared/ui/footnote';
import type { Critique } from '../../services/critique-schemas';
import { CriticResult } from '../critic-result';
import { FrameCriticResult } from '../frame-critic-result';
import { LoopSetting } from '../loop-setting';
import { MeasuredStep } from '../measured-step';
import { ProviderChoices } from '../provider-choices';
import { SidePanel } from '../side-panel';
import { StepConnections } from '../step-connections';
import { StepSettings } from '../step-settings';
import { TopicField } from '../topic-field';

type Props = {
  workflow: Workflow;
  types: readonly NodeType[];
  node: WorkflowNode;
  step: Step | undefined;
  critique: Critique | undefined;
  locked: string | null;
  topic: string;
  topicMissing: boolean;
  takeFocus: boolean;
  rerun: ReactNode;
  onTopic: (topic: string) => void;
  onParam: (name: string, value: string | number, key?: string) => void;
  onConnect: (to: string, from: string | null) => void;
  onLoop: (rounds: number | null) => void;
  onDelete: () => void;
  onClose: () => void;
};

export function StepPanel(props: Props) {
  const { workflow, types, node, step, locked, takeFocus } = props;
  const type = types.find((candidate) => candidate.type === node.type);
  const isLocked = locked !== null;
  const heading = useRef<HTMLHeadingElement>(null);

  // biome-ignore lint/correctness/useExhaustiveDependencies: a new step takes the focus again.
  useEffect(() => {
    if (takeFocus && node.type !== 'topic') heading.current?.focus();
  }, [takeFocus, node.id]);

  return (
    <SidePanel title={stepName(node, types)} titleRef={heading} onClose={props.onClose}>
      <Footnote>{type?.description}</Footnote>
      {step?.error && <ErrorText>{step.error}</ErrorText>}
      {props.critique &&
        ('frames' in props.critique ? (
          <FrameCriticResult critique={props.critique} />
        ) : (
          <CriticResult critique={props.critique} />
        ))}
      {node.type === 'topic' && (
        <TopicField
          topic={props.topic}
          isMissing={props.topicMissing}
          isLocked={isLocked}
          takeFocus={takeFocus}
          onTopic={props.onTopic}
        />
      )}
      <ProviderChoices
        name={node.id}
        providers={type?.providers ?? []}
        chosen={node.params.provider}
        isLocked={isLocked}
        onProvider={(id) => props.onParam('provider', id)}
      />
      <StepSettings node={node} type={type} locked={isLocked} onParam={props.onParam} />
      {type?.answer && (
        <LoopSetting
          workflow={workflow}
          types={types}
          node={node}
          isLocked={isLocked}
          onLoop={props.onLoop}
        />
      )}
      <StepConnections
        workflow={workflow}
        types={types}
        id={node.id}
        isLocked={isLocked}
        onConnect={props.onConnect}
      />
      {step && <MeasuredStep step={step} />}
      {props.rerun}
      {locked ? (
        <Footnote>{locked}</Footnote>
      ) : (
        <Button tone="danger" onClick={props.onDelete}>
          Delete step
        </Button>
      )}
    </SidePanel>
  );
}
