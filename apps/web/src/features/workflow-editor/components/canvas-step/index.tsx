import { Handle, type NodeProps, Position } from '@xyflow/react';
import { type StepNode, UNUSED } from '../canvas/helpers';
import { canvasStep, port } from '../canvas/styles';
import { StepIcon } from '../step-icon';

function frameOf(data: StepNode['data'], isSelected: boolean) {
  if (isSelected) return 'selected';
  const status = data.run?.status;
  if (status === 'failed' || status === 'running') return status;
  if (data.unused) return 'unused';
  return data.needs === null ? 'plain' : 'needs';
}

function toneOf(data: StepNode['data']) {
  const status = data.run?.status;
  if (status === 'done' || status === 'running' || status === 'failed') return status;
  return 'idle';
}

export function CanvasStep({ data, selected }: NodeProps<StepNode>) {
  const styles = canvasStep({
    frame: frameOf(data, selected),
    unused: data.unused,
    status: toneOf(data),
  });
  const portClass = port({ connectable: data.connectable });
  return (
    <div className={styles.box()}>
      {data.takes && (
        <Handle
          type="target"
          position={Position.Left}
          className={portClass}
          isConnectable={data.connectable}
        />
      )}
      <div className={styles.name()}>
        <StepIcon type={data.type} />
        {data.title}
      </div>
      {data.needs && <div className={styles.line({ class: 'text-destructive' })}>{data.needs}</div>}
      {data.unused && <div className={styles.line()}>{UNUSED}</div>}
      {data.subtitle && !data.needs && !data.unused && (
        <div className={styles.line()} title={data.subtitle}>
          {data.cloud && <span className="text-link">Cloud · </span>}
          {data.subtitle}
        </div>
      )}
      {data.run && (
        <div className={styles.run()}>
          <span className={styles.dot()} />
          {data.run.detail}
        </div>
      )}
      {data.gives && (
        <Handle
          type="source"
          position={Position.Right}
          className={portClass}
          isConnectable={data.connectable}
        />
      )}
    </div>
  );
}
