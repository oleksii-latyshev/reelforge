// The node registry and templates for the mock API. mock-workflow.json is the real API's answer to
// `GET /api/nodes` and `GET /api/workflows/templates` with no cloud key set; save it again when
// the registry or the template changes.

import type { Job, NodeType, Workflow, WorkflowNode } from '../src/api.js';
import { tidyUp } from '../src/tidy-up.js';
import recorded from './mock-workflow.json' with { type: 'json' };

/** As recorded, but with an ElevenLabs key, so choosing a cloud model can be clicked through. */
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

/** The workflow a job runs, with its topic: the one it was created with, or the default. */
export function jobWorkflow(topic: string, workflow: Workflow = defaultWorkflow()): Workflow {
  const nodes = workflow.nodes.map((node) =>
    node.type === 'topic' ? { ...node, params: { text: topic } } : node,
  );
  return { ...workflow, nodes };
}

/** The steps a job reports: every node but the topic, columns from the left as a stand-in for the scheduler. */
export function stepsOf(workflow: Workflow = defaultWorkflow()): WorkflowNode[] {
  return tidyUp(workflow)
    .nodes.filter((node) => node.type !== 'topic')
    .sort((a, b) => a.position.x - b.position.x);
}

/** The answer to a GET about workflows, or null for any other path. */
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
