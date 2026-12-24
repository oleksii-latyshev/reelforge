import { describe, expect, it } from 'bun:test';
import { defaultWorkflow, nodeTypes } from '../../../../../dev/mock-workflow';
import type { NodeType, Workflow } from '../../types';
import { addStep } from '../steps';
import { connect, deleteArrow, disconnect, inputsOf, join, setLoop, writerOf } from '.';

const standard = defaultWorkflow();
function typeNamed(name: string): NodeType {
  const type = nodeTypes.find((candidate) => candidate.type === name);
  if (!type) throw new Error(`no type ${name}`);
  return type;
}
function add(workflow: Workflow, name: string, arrow: Parameters<typeof addStep>[3] = null) {
  return addStep(workflow, nodeTypes, typeNamed(name), arrow);
}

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

  it('refuses a loop of made-up types, whatever the ports, and a step with itself', () => {
    const echo = { ...typeNamed('script'), type: 'echo', inputs: { a: 'X' }, outputs: { b: 'X' } };
    function node(id: string) {
      return { id, type: 'echo', params: {}, position: { x: 0, y: 0 } };
    }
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

const critic = { id: 'agent', type: 'agent', params: {}, position: { x: 480, y: 300 } };
const judged: Workflow = {
  ...defaultWorkflow(),
  nodes: [...defaultWorkflow().nodes, critic],
  edges: [
    ...defaultWorkflow().edges,
    { from: 'script.script', to: 'agent.script', max_rounds: null },
  ],
};
function loopsBack(workflow: Workflow) {
  return workflow.edges.filter((edge) => edge.max_rounds !== null);
}

describe('a critic loop', () => {
  it('sends the notes back to the script the critic reads', () => {
    expect(writerOf(judged, nodeTypes, 'agent')).toBe('script');

    const looped = setLoop(judged, nodeTypes, 'agent', 3);

    expect(loopsBack(looped)).toEqual([{ from: 'agent.notes', to: 'script.notes', max_rounds: 3 }]);
    expect(loopsBack(setLoop(looped, nodeTypes, 'agent', 5))).toEqual([
      { from: 'agent.notes', to: 'script.notes', max_rounds: 5 },
    ]);
    expect(loopsBack(setLoop(looped, nodeTypes, 'agent', null))).toEqual([]);
  });

  it('has no writer until the critic reads a script', () => {
    const alone = { ...judged, edges: defaultWorkflow().edges };
    expect(writerOf(alone, nodeTypes, 'agent')).toBeNull();
    expect(loopsBack(setLoop(alone, nodeTypes, 'agent', 3))).toEqual([]);
  });

  it('ends when the critic stops reading that script', () => {
    const looped = setLoop(judged, nodeTypes, 'agent', 3);

    expect(loopsBack(disconnect(looped, 'agent.script'))).toEqual([]);
    expect(loopsBack(deleteArrow(looped, { source: 'script', target: 'agent' }))).toEqual([]);
    expect(
      loopsBack(connect(looped, { from: 'keyframes.images', to: 'depth.images' })),
    ).toHaveLength(1);
  });

  it('sends weak frames back to the keyframes, not to the script it also reads', () => {
    const type = 'frame-critic';
    const reads = [
      { from: 'script.script', to: 'eye.script', max_rounds: null },
      { from: 'keyframes.images', to: 'eye.images', max_rounds: null },
    ];
    const watched: Workflow = {
      ...defaultWorkflow(),
      nodes: [...defaultWorkflow().nodes, { ...critic, id: 'eye', type }],
      edges: [...defaultWorkflow().edges, ...reads],
    };

    const looped = setLoop(watched, nodeTypes, 'eye', 2);

    expect(loopsBack(looped)).toEqual([
      { from: 'eye.notes', to: 'keyframes.notes', max_rounds: 2 },
    ]);
    expect(loopsBack(disconnect(looped, 'eye.images'))).toEqual([]);
  });
});
