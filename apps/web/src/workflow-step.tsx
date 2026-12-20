import { Handle, type Node, type NodeProps, Position } from '@xyflow/react';
import type { CanvasStep } from './workflow-graph.js';

export type StepNode = Node<CanvasStep, 'step'>;

// Presentation only: a step type without an entry gets the neutral colour and a plain square.
const LOOKS: Record<string, { tone: string; icon: string }> = {
  topic: { tone: 'start', icon: 'M2.5 3.5h11v7.5h-6l-3 2.5V11h-2z' },
  script: { tone: 'story', icon: 'M10.5 2.5l3 3-7.5 7.5H3v-3z' },
  keyframes: { tone: 'picture', icon: 'M2.5 3.5h11v9h-11zM2.5 10.5l3-3 2.5 2.5 2-2 3.5 3.5' },
  depth: {
    tone: 'picture',
    icon: 'M8 2.5l5.5 2.8L8 8 2.5 5.3zM2.5 8.2L8 11l5.5-2.8M2.5 11L8 13.8l5.5-2.8',
  },
  voice: { tone: 'sound', icon: 'M2.5 7v2M5 5.5v5M7.5 3.5v9M10 5.5v5M12.5 7v2' },
  subtitles: { tone: 'sound', icon: 'M2.5 4h11v8h-11zM5 7.5h6M5 9.5h4' },
  motion: { tone: 'video', icon: 'M2.5 4.5h8v7h-8zM10.5 7l3-1.8v5.6l-3-1.8' },
  assemble: { tone: 'video', icon: 'M2.5 3h11v10h-11zM5 3v10M11 3v10M2.5 8H5M11 8h2.5' },
};
const PLAIN = { tone: 'start', icon: 'M3.5 3.5h9v9h-9z' };

export function WorkflowStep({ data }: NodeProps<StepNode>) {
  const { tone, icon } = LOOKS[data.type] ?? PLAIN;
  return (
    <div className="canvas-step" data-tone={tone} data-status={data.run?.status}>
      <Handle type="target" position={Position.Left} isConnectable={false} />
      <div className="canvas-step-name">
        <span className="canvas-step-icon">
          <Icon path={icon} />
        </span>
        {data.title}
      </div>
      {data.subtitle && (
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
      <Handle type="source" position={Position.Right} isConnectable={false} />
    </div>
  );
}

function Icon({ path }: { path: string }) {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true">
      <path d={path} />
    </svg>
  );
}
