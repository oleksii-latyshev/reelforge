import type { Workflow } from '../../types';

export function portable({ version, name, nodes, edges, notes }: Workflow): Workflow {
  const blank = nodes.map((node) =>
    node.type === 'topic' ? { ...node, params: { ...node.params, text: '' } } : node,
  );
  return { version, name: name.trim(), nodes: blank, edges, notes };
}

export function meaning({ nodes, edges }: Workflow): string {
  const steps = nodes.map(({ id, type, params }) => {
    const set = Object.entries(params)
      .filter(([name]) => type !== 'topic' || name !== 'text')
      .map(([name, value]) => [name, typeof value === 'string' ? value.trim() : value] as const);
    return JSON.stringify([id, type, set.sort(([x], [y]) => x.localeCompare(y))]);
  });
  const arrows = edges.map(({ from, to, max_rounds }) => JSON.stringify([from, to, max_rounds]));
  return JSON.stringify([steps.sort(), arrows.sort()]);
}

export function sameFile(a: Workflow, b: Workflow): boolean {
  return content(a) === content(b);
}

function content(workflow: Workflow): string {
  const places = workflow.nodes.map(({ id, position }) => [id, position.x, position.y].join());
  const notes = workflow.notes.map(({ id, text, position }) =>
    JSON.stringify([id, text, position.x, position.y]),
  );
  return JSON.stringify([workflow.name.trim(), meaning(workflow), places.sort(), notes.sort()]);
}
