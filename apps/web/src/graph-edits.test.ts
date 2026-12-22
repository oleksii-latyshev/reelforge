import { describe, expect, it } from 'bun:test';
import { defaultWorkflow, nodeTypes } from '../dev/mock-workflow.js';
import type { NodeType, Workflow } from './api.js';
import {
  addStep,
  connect,
  deleteArrow,
  deleteStep,
  disconnect,
  inputsOf,
  join,
  library,
  missing,
  moveStep,
  problemLine,
} from './graph-edits.js';
import { tidyUp } from './tidy-up.js';
import { stepName } from './workflow-graph.js';

const standard = defaultWorkflow();
const typeNamed = (name: string): NodeType => {
  const type = nodeTypes.find((candidate) => candidate.type === name);
  if (!type) throw new Error(`no type ${name}`);
  return type;
};
const add = (workflow: Workflow, name: string, arrow: Parameters<typeof addStep>[3] = null) =>
  addStep(workflow, nodeTypes, typeNamed(name), arrow);
const edges = (workflow: Workflow) => workflow.edges.map(({ from, to }) => `${from} ${to}`).sort();

describe('join', () => {
  const without = deleteArrow(standard, { source: 'voice', target: 'subtitles' });

  it('joins ports of the same type', () => {
    expect(join(without, nodeTypes, { source: 'voice', target: 'subtitles' })).toEqual({
      from: 'voice.audio',
      to: 'subtitles.audio',
    });
  });

  it('refuses steps that have no port type in common', () => {
    expect(join(standard, nodeTypes, { source: 'depth', target: 'voice' })).toBeNull();
    expect(join(standard, nodeTypes, { source: 'assemble', target: 'script' })).toBeNull();
  });

  it('refuses a loop, whatever the ports, and a step with itself', () => {
    // Types made to loop: no real pair of step types can.
    const echo = { ...typeNamed('script'), type: 'echo', inputs: { a: 'X' }, outputs: { b: 'X' } };
    const node = (id: string) => ({ id, type: 'echo', params: {}, position: { x: 0, y: 0 } });
    const chain: Workflow = {
      version: 1,
      name: 'Chain',
      nodes: [node('one'), node('two'), node('three')],
      edges: [
        { from: 'one.b', to: 'two.a', max_rounds: null },
        { from: 'two.b', to: 'three.a', max_rounds: null },
      ],
      notes: [],
    };
    expect(join(chain, [echo], { source: 'three', target: 'one' })).toBeNull();
    expect(join(chain, [echo], { source: 'one', target: 'one' })).toBeNull();
    expect(join(chain, [echo], { source: 'one', target: 'three' })).not.toBeNull();
    const first = inputsOf(chain, [echo], 'one')[0];
    expect(first?.choices).toEqual([]);
  });

  it('refuses an arrow that is already there, and replaces the one of another step', () => {
    expect(join(standard, nodeTypes, { source: 'voice', target: 'subtitles' })).toBeNull();
    const two = add(standard, 'voice').workflow;
    const ports = join(two, nodeTypes, { source: 'voice-2', target: 'subtitles' });
    if (!ports) throw new Error('not joined');
    const into = connect(two, ports).edges.filter((edge) => edge.to === 'subtitles.audio');
    expect(into.map((edge) => edge.from)).toEqual(['voice-2.audio']);
  });
});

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
  const names = (workflow: Workflow, arrow: Parameters<typeof library>[2]) =>
    library(workflow, nodeTypes, arrow).map(({ type }) => type);

  it('offers every step of the engine, and Topic only when there is none', () => {
    expect(names(standard, null)).toEqual(nodeTypes.map(({ type }) => type).slice(1));
    expect(names(deleteStep(standard, 'topic'), null)).toContain('topic');
  });

  it('offers on an arrow only what can join one of its ends', () => {
    expect(names(standard, { source: 'subtitles', target: 'assemble' })).not.toContain('depth');
    expect(names(standard, { source: 'keyframes', target: 'motion' })).toContain('depth');
  });
});

describe('problems', () => {
  it('says in words what a step needs', () => {
    expect(problemLine(standard, nodeTypes)).toBeNull();
    const without = deleteStep(deleteStep(standard, 'depth'), 'keyframes');
    expect(missing(without, nodeTypes)).toEqual(new Map([['motion', 'Needs Keyframes and Depth']]));
    expect(problemLine(without, nodeTypes)).toBe('Motion needs Keyframes and Depth.');
    expect(problemLine(deleteStep(standard, 'voice'), nodeTypes)).toBe(
      'Subtitles needs Voice. 2 more to connect.',
    );
    expect(problemLine({ ...standard, nodes: [] }, nodeTypes)).toMatch('no steps');
  });

  it('counts an input freed on its own', () => {
    expect(missing(disconnect(standard, 'depth.images'), nodeTypes).get('depth')).toBe(
      'Needs Keyframes',
    );
  });
});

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
