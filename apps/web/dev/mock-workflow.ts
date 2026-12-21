// The node registry and templates for the mock API. mock-workflow.json is the real API's answer to
// `GET /api/nodes` and `GET /api/workflows/templates` with no cloud key set; save it again when
// the registry or the template changes.

import type { Critique, Job, NodeType, Workflow, WorkflowCheck, WorkflowNode } from '../src/api.js';
import { inputsOf } from '../src/graph-edits.js';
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

/** The measured peaks of reelforge/workflow/check.py, by model or step type. */
const MEASURED_GB: Record<string, number> = {
  topic: 0.1,
  ollama: 6.1,
  mflux: 10.8,
  'depth-anything': 1.7,
  kokoro: 4.3,
  whisper: 3.2,
  parallax: 1.5,
  assemble: 0.7,
};

/** A stand-in for `POST /api/workflows/check`: missing inputs, peak memory and unused steps. */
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

/** `<critic>/answer.json` of a finished critic: one point below the default pass score. */
export function critiqueFile(
  job: Job,
  workflow: Workflow | undefined,
  file: string,
): Critique | null {
  const critic = workflow?.nodes.find(
    ({ id, type }) => type === 'agent' && file === `${id}/answer.json`,
  );
  const step = job.steps.find(({ name }) => name === critic?.id);
  if (!critic || step?.status !== 'done') return null;
  const pass = typeof critic.params.pass_score === 'number' ? critic.params.pass_score : 8;
  const notes =
    'Scene 2 says octopuses are fish; they are molluscs. The hook in scene 1 asks a question ' +
    'the video never answers. Scene 6 ends on a fact instead of a payoff.';
  return { score: 7, weakest_scene: 2, notes, pass_score: pass, passed: 7 >= pass };
}
