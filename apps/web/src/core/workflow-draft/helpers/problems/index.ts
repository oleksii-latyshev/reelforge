import type { NodeType, Workflow } from '../../types';
import { stepName } from '../graph';
import { inputsOf } from '../wiring';

export function makers(types: readonly NodeType[], kind: string): string {
  const titles = types
    .filter((type) => Object.values(type.outputs).includes(kind))
    .map((type) => type.title);
  return titles.join(' or ') || kind;
}

export function missing(workflow: Workflow, types: readonly NodeType[]): Map<string, string> {
  const needs = workflow.nodes.flatMap((node): [string, string][] => {
    const free = inputsOf(workflow, types, node.id).filter((input) => input.from === null);
    const names = free.map((input) => makers(types, input.kind));
    const last = names.pop();
    if (last === undefined) return [];
    return [[node.id, `Needs ${names.length > 0 ? `${names.join(', ')} and ${last}` : last}`]];
  });
  return new Map(needs);
}

export function problemLine(workflow: Workflow, types: readonly NodeType[]): string | null {
  if (workflow.nodes.length === 0) return 'The workflow has no steps. Add one.';
  const needs = missing(workflow, types);
  const first = workflow.nodes.find((node) => needs.has(node.id));
  if (!first) return null;
  const line = `${stepName(first, types)} ${needs.get(first.id)?.replace('Needs', 'needs')}.`;
  return needs.size > 1 ? `${line} ${needs.size - 1} more to connect.` : line;
}
