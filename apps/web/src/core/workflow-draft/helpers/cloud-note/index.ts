import type { NodeType, Workflow } from '../../types';
import { stepName } from '../graph';

export function cloudNote(workflow: Workflow, types: readonly NodeType[]): string | null {
  const steps = workflow.nodes.flatMap((node) => {
    const type = types.find((candidate) => candidate.type === node.type);
    const provider = type?.providers.find((candidate) => candidate.id === node.params.provider);
    return provider && !provider.local ? [`${stepName(node, types)} (${provider.title})`] : [];
  });
  if (steps.length === 0) return null;
  return `In the cloud with your key: ${steps.join(', ')}. The rest runs on this Mac.`;
}
