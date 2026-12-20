// What the user changed before a run: the topic and the model of each step. Pure.

import type { NodeType, Workflow } from './api.js';

export type Edits = {
  /** Null while the topic is as it was. */
  topic: string | null;
  /** Node id → the provider chosen instead of the workflow's own. */
  providers: Record<string, string>;
};

export const NO_EDITS: Edits = { topic: null, providers: {} };

/** Chooses a step's provider; choosing the one the workflow has takes the change back. */
export function chooseProvider(
  edits: Edits,
  workflow: Workflow,
  nodeId: string,
  provider: string,
): Edits {
  const { [nodeId]: _previous, ...others } = edits.providers;
  const own = workflow.nodes.find((node) => node.id === nodeId)?.params.provider;
  return {
    ...edits,
    providers: provider === own ? others : { ...others, [nodeId]: provider },
  };
}

/** Whether a run would differ from the job on screen (null: from the default workflow). */
export function isChanged(edits: Edits, jobTopic: string | null): boolean {
  const topicChanged =
    jobTopic !== null && edits.topic !== null && edits.topic.trim() !== jobTopic.trim();
  return topicChanged || Object.keys(edits.providers).length > 0;
}

/** The workflow with the edits in its params; the topic goes to every topic step. */
export function withEdits(workflow: Workflow, { topic, providers }: Edits): Workflow {
  const nodes = workflow.nodes.map((node) => {
    const provider = providers[node.id];
    if (provider !== undefined) return { ...node, params: { ...node.params, provider } };
    if (node.type === 'topic' && topic !== null) {
      return { ...node, params: { ...node.params, text: topic.trim() } };
    }
    return node;
  });
  return { ...workflow, nodes };
}

/** One line naming the steps that leave this Mac, or null when everything runs locally. */
export function cloudNote(workflow: Workflow, types: NodeType[]): string | null {
  const steps = workflow.nodes.flatMap((node) => {
    const type = types.find((candidate) => candidate.type === node.type);
    const provider = type?.providers.find((candidate) => candidate.id === node.params.provider);
    return type && provider && !provider.local ? [`${type.title} (${provider.title})`] : [];
  });
  if (steps.length === 0) return null;
  return `In the cloud with your key: ${steps.join(', ')}. The rest runs on this Mac.`;
}
