// The node registry and templates for the mock API. mock-workflow.json is the real API's answer to
// `GET /api/nodes` and `GET /api/workflows/templates` with no cloud key set; save it again when
// the registry or the template changes.

import type { Job, NodeType, Workflow } from '../src/api.js';
import recorded from './mock-workflow.json' with { type: 'json' };

export const nodeTypes: NodeType[] = recorded.nodes;
const templates: { id: string; workflow: Workflow }[] = recorded.templates;

export function defaultWorkflow(): Workflow {
  const standard = templates[0];
  if (!standard) throw new Error('mock-workflow.json has no template');
  return standard.workflow;
}

export function jobWorkflow(topic: string): Workflow {
  const workflow = defaultWorkflow();
  const nodes = workflow.nodes.map((node) =>
    node.type === 'topic' ? { ...node, params: { text: topic } } : node,
  );
  return { ...workflow, nodes };
}

/** The answer to a GET about workflows, or null for any other path. */
export function workflowRoute(path: string, job: Job | undefined): unknown {
  if (path === '/nodes') return nodeTypes;
  if (path === '/workflows/templates') return templates;
  if (job && path === `/jobs/${job.id}/workflow`) return jobWorkflow(job.topic);
  return null;
}
