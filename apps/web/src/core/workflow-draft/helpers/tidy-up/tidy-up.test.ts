import { describe, expect, it } from 'bun:test';
import { defaultWorkflow, nodeTypes } from '../../../../../dev/mock-workflow';
import type { NodeType, Workflow } from '../../types';
import { addStep, deleteStep, moveStep } from '../steps';
import { tidyUp } from '.';

const standard = defaultWorkflow();
function typeNamed(name: string): NodeType {
  const type = nodeTypes.find((candidate) => candidate.type === name);
  if (!type) throw new Error(`no type ${name}`);
  return type;
}
function add(workflow: Workflow, name: string, arrow: Parameters<typeof addStep>[3] = null) {
  return addStep(workflow, nodeTypes, typeNamed(name), arrow);
}

describe('tidyUp', () => {
  it('leaves the built-in workflow as it is and puts moved steps back', () => {
    expect(tidyUp(standard)).toEqual(standard);
    expect(tidyUp(moveStep(standard, 'motion', { x: 40, y: 900 }))).toEqual(standard);
  });

  it('never puts two steps in one place', () => {
    let workflow = standard;
    for (const name of ['voice', 'keyframes', 'voice', 'depth', 'assemble']) {
      workflow = add(workflow, name).workflow;
    }
    const tidy = tidyUp(deleteStep(workflow, 'script'));
    const spots = tidy.nodes.map(({ position }) => `${position.x} ${position.y}`);
    expect(new Set(spots).size).toBe(spots.length);
  });
});
