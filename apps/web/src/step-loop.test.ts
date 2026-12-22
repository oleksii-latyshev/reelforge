import { describe, expect, it } from 'bun:test';
import { defaultWorkflow, nodeTypes } from '../dev/mock-workflow.js';
import type { Workflow } from './api.js';
import { connect, deleteArrow, disconnect, setLoop, writerOf } from './graph-edits.js';
import { loopOutcome } from './step-loop.js';
import { connections, loopRounds, runDetail } from './workflow-graph.js';

const critic = { id: 'agent', type: 'agent', params: {}, position: { x: 480, y: 300 } };
/** The default workflow with a critic that reads the script. */
const judged: Workflow = {
  ...defaultWorkflow(),
  nodes: [...defaultWorkflow().nodes, critic],
  edges: [
    ...defaultWorkflow().edges,
    { from: 'script.script', to: 'agent.script', max_rounds: null },
  ],
};
const back = (workflow: Workflow) => workflow.edges.filter((edge) => edge.max_rounds !== null);

describe('a critic loop', () => {
  it('sends the notes back to the script the critic reads', () => {
    expect(writerOf(judged, nodeTypes, 'agent')).toBe('script');

    const looped = setLoop(judged, nodeTypes, 'agent', 3);

    expect(back(looped)).toEqual([{ from: 'agent.notes', to: 'script.notes', max_rounds: 3 }]);
    expect(back(setLoop(looped, nodeTypes, 'agent', 5))).toEqual([
      { from: 'agent.notes', to: 'script.notes', max_rounds: 5 },
    ]);
    expect(back(setLoop(looped, nodeTypes, 'agent', null))).toEqual([]);
  });

  it('has no writer until the critic reads a script', () => {
    const alone = { ...judged, edges: defaultWorkflow().edges };
    expect(writerOf(alone, nodeTypes, 'agent')).toBeNull();
    expect(back(setLoop(alone, nodeTypes, 'agent', 3))).toEqual([]);
  });

  it('ends when the critic stops reading that script', () => {
    const looped = setLoop(judged, nodeTypes, 'agent', 3);

    expect(back(disconnect(looped, 'agent.script'))).toEqual([]);
    expect(back(deleteArrow(looped, { source: 'script', target: 'agent' }))).toEqual([]);
    expect(back(connect(looped, { from: 'keyframes.images', to: 'depth.images' }))).toHaveLength(1);
  });

  it('draws the arrow back with its limit, and the round on both steps', () => {
    const looped = setLoop(judged, nodeTypes, 'agent', 3);

    expect(connections(looped, null).find(({ id }) => id === 'agent-script')?.rounds).toBe(3);
    expect(loopRounds(looped)).toEqual(
      new Map([
        ['agent', 3],
        ['script', 3],
      ]),
    );
    const running = {
      name: 'script',
      status: 'running' as const,
      scenes_done: 0,
      scenes_total: null,
      seconds: null,
      peak_memory_mb: null,
      error: null,
      round: 2,
    };
    expect(runDetail(running, undefined, 3)).toBe('Round 2 of 3');
  });

  it('says how the loop ended', () => {
    const passed = { max_rounds: 3, scores: [6, 9], ended: 'passed' as const, kept: 2 };
    expect(loopOutcome(passed)).toBe('Passed in round 2 of 3.');
    const limit = { max_rounds: 3, scores: [6, 7, 5], ended: 'limit' as const, kept: 2 };
    expect(loopOutcome(limit)).toBe('No round passed in 3 rounds. Kept round 2, the best score.');
  });
});
