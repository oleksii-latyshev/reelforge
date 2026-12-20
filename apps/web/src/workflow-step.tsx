import { Handle, type Node, type NodeProps, Position } from '@xyflow/react';
import { StepIcon, toneOf } from './step-look.js';
import type { CanvasStep } from './workflow-graph.js';

export type StepData = CanvasStep & {
  /** What the step cannot run without: "Needs Voice". */
  needs: string | null;
  takes: boolean;
  gives: boolean;
  connectable: boolean;
};
export type StepNode = Node<StepData, 'step'>;

export function WorkflowStep({ data }: NodeProps<StepNode>) {
  return (
    <div
      className="canvas-step"
      data-tone={toneOf(data.type)}
      data-status={data.run?.status}
      data-needs={data.needs !== null}
    >
      {data.takes && (
        <Handle type="target" position={Position.Left} isConnectable={data.connectable} />
      )}
      <div className="canvas-step-name">
        <StepIcon type={data.type} />
        {data.title}
      </div>
      {data.needs && <div className="canvas-step-needs">{data.needs}</div>}
      {data.subtitle && !data.needs && (
        <div className="canvas-step-model" title={data.subtitle}>
          {data.cloud && <span className="canvas-step-cloud">Cloud · </span>}
          {data.subtitle}
        </div>
      )}
      {data.run && (
        <div className="canvas-step-run">
          <span className="canvas-step-dot" />
          {data.run.detail}
        </div>
      )}
      {data.gives && (
        <Handle type="source" position={Position.Right} isConnectable={data.connectable} />
      )}
    </div>
  );
}
