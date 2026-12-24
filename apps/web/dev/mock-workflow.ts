import type { JobModel as Job, WorkflowCheck } from '../src/core/api/bindings/openapi';
import { tidyUp } from '../src/core/workflow-draft/helpers/tidy-up';
import { inputsOf } from '../src/core/workflow-draft/helpers/wiring';
import type { NodeType, Workflow, WorkflowNode } from '../src/core/workflow-draft/types';
import recorded from './mock-workflow.json' with { type: 'json' };

export const nodeTypes: NodeType[] = recorded.nodes.map((node) => ({
  ...node,
  providers: node.providers.map((provider) =>
    provider.id === 'elevenlabs' ? { ...provider, available: true } : provider,
  ),
}));
const templates: { id: string; workflow: Workflow }[] = recorded.templates;

export function defaultWorkflow(): Workflow {
  const standard = templates[0];
  if (!standard) throw new Error('mock-workflow.json has no template');
  return standard.workflow;
}

export function jobWorkflow(topic: string, workflow: Workflow = defaultWorkflow()): Workflow {
  const nodes = workflow.nodes.map((node) =>
    node.type === 'topic' ? { ...node, params: { text: topic } } : node,
  );
  return { ...workflow, nodes };
}

function byColumnThenCriticFirst(a: WorkflowNode, b: WorkflowNode): number {
  return a.position.x - b.position.x || Number(b.type === 'agent') - Number(a.type === 'agent');
}

export function stepsOf(workflow: Workflow = defaultWorkflow()): WorkflowNode[] {
  return tidyUp(workflow)
    .nodes.filter((node) => node.type !== 'topic')
    .sort(byColumnThenCriticFirst);
}

const MEASURED_GB: Record<string, number> = {
  topic: 0.1,
  review: 0.1,
  ollama: 6.2,
  'qwen3-vl': 8.5,
  'flux2-klein': 8.6,
  mflux: 10.8,
  'depth-anything': 1.8,
  kokoro: 4.3,
  whisper: 3.2,
  parallax: 2.1,
  assemble: 1.7,
};

export function check(workflow: Workflow): WorkflowCheck {
  const problems: WorkflowCheck['problems'] = workflow.nodes.flatMap(({ id }) =>
    inputsOf(workflow, nodeTypes, id)
      .filter((input) => input.from === null)
      .map(({ ref, kind }) => ({
        message: `Input ${ref} (${kind}) is not connected; add an edge from a ${kind} output.`,
        node: id,
        port: ref.split('.')[1] ?? null,
      })),
  );
  if (workflow.nodes.length === 0) {
    const message = 'The workflow has no steps. Add one.';
    problems.push({ message, node: null, port: null });
  }
  const peaks = workflow.nodes.map(({ id, type, params }) => ({
    node: id,
    gb: MEASURED_GB[typeof params.provider === 'string' ? params.provider : type],
  }));
  const measured = peaks.flatMap(({ node, gb }) => (gb === undefined ? [] : [{ node, gb }]));
  const taken = new Set(workflow.edges.map((edge) => edge.from.split('.')[0]));
  return {
    problems,
    peak: measured.sort((a, b) => b.gb - a.gb)[0] ?? null,
    limit_gb: 11,
    unmeasured: peaks.filter(({ gb }) => gb === undefined).map(({ node }) => node),
    unused: workflow.nodes
      .filter(({ id, type }) => type !== 'assemble' && !taken.has(id))
      .map(({ id }) => id),
  };
}

export function workflowRoute(
  path: string,
  job: Job | undefined,
  workflow: Workflow | undefined,
): unknown {
  if (path === '/nodes') return nodeTypes;
  if (path === '/workflows/templates') return templates;
  if (job && path === `/jobs/${job.id}/workflow`) return jobWorkflow(job.topic, workflow);
  return null;
}
