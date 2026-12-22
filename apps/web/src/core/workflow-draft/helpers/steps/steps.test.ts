import { describe, expect, it } from 'bun:test';
import { defaultWorkflow, nodeTypes } from '../../../../../dev/mock-workflow';
import type { NodeType, Workflow } from '../../types';
import { stepName } from '../graph';
import { missing } from '../problems';
import { addStep, deleteStep, library } from '.';

const standard = defaultWorkflow();
function typeNamed(name: string): NodeType {
  const type = nodeTypes.find((candidate) => candidate.type === name);
  if (!type) throw new Error(`no type ${name}`);
  return type;
}
function add(workflow: Workflow, name: string, arrow: Parameters<typeof addStep>[3] = null) {
  return addStep(workflow, nodeTypes, typeNamed(name), arrow);
}
function edges(workflow: Workflow) {
  return workflow.edges.map(({ from, to }) => `${from} ${to}`).sort();
}

describe('addStep', () => {
  it('puts a deleted step back as it was', () => {
    for (const name of ['script', 'keyframes', 'depth', 'voice', 'subtitles', 'motion']) {
      const healed = add(deleteStep(standard, name), name).workflow;
      expect(edges(healed)).toEqual(edges(standard));
      expect(missing(healed, nodeTypes).size).toBe(0);
    }
    const { workflow } = add(deleteStep(standard, 'depth'), 'depth');
    expect(workflow.nodes.at(-1)).toEqual(standard.nodes.find(({ id }) => id === 'depth'));
  });

  it('takes the target of an arrow over and gets its inputs from the source', () => {
    const { workflow, id } = add(standard, 'keyframes', { source: 'script', target: 'depth' });
    expect(id).toBe('keyframes-2');
    expect(edges(workflow)).toContain('script.script keyframes-2.script');
    expect(edges(workflow)).toContain('keyframes-2.images depth.images');
    expect(edges(workflow)).toContain('keyframes.images motion.images');
    expect(edges(workflow)).not.toContain('keyframes.images depth.images');
    expect(missing(workflow, nodeTypes).size).toBe(0);
  });

  it('does not cover another step and leaves connected inputs alone', () => {
    const { workflow } = add(standard, 'voice');
    const spots = workflow.nodes.map(({ position }) => `${position.x} ${position.y}`);
    expect(new Set(spots).size).toBe(spots.length);
    expect(workflow.edges).toHaveLength(standard.edges.length + 1);
  });

  it('starts an empty workflow and numbers steps of one type', () => {
    const empty = { ...standard, nodes: [], edges: [] };
    expect(add(empty, 'script').workflow.nodes[0]?.params).toEqual({
      provider: 'ollama',
      instructions: '',
    });
    const third = add(add(standard, 'voice').workflow, 'voice').workflow.nodes.at(-1);
    expect(third && stepName(third, nodeTypes)).toBe('Voice 3');
  });
});

describe('library', () => {
  function names(workflow: Workflow, arrow: Parameters<typeof library>[2]) {
    return library(workflow, nodeTypes, arrow).map(({ type }) => type);
  }

  it('offers every step of the engine, and Topic only when there is none', () => {
    expect(names(standard, null)).toEqual(nodeTypes.map(({ type }) => type).slice(1));
    expect(names(deleteStep(standard, 'topic'), null)).toContain('topic');
  });

  it('offers on an arrow only what can join one of its ends', () => {
    expect(names(standard, { source: 'subtitles', target: 'assemble' })).not.toContain('depth');
    expect(names(standard, { source: 'keyframes', target: 'motion' })).toContain('depth');
  });
});
