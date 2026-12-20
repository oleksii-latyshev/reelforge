// What leaves the canvas: the workflow as a file or as a saved copy, without the topic. Pure.

import type { Workflow } from './api.js';
import { meaning } from './workflow-edits.js';

/** The workflow without the topic, which belongs to one video. */
export function portable({ version, name, nodes, edges, notes }: Workflow): Workflow {
  const blank = nodes.map((node) =>
    node.type === 'topic' ? { ...node, params: { ...node.params, text: '' } } : node,
  );
  return { version, name: name.trim(), nodes: blank, edges, notes };
}

export function toFile(workflow: Workflow): string {
  return `${JSON.stringify(portable(workflow), null, 2)}\n`;
}

/** "Night reel!" → "night-reel.workflow.json". */
export function fileName(workflow: Workflow): string {
  const words = workflow.name.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? ['reelforge'];
  return `${words.join('-').slice(0, 60)}.workflow.json`;
}

/** Whether saving one would change nothing in the other: name, steps, settings, layout, notes. */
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
