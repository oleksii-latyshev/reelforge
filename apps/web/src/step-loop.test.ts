import { describe, expect, it } from 'bun:test';
import { connections, setLoop, type Workflow } from '@/core/workflow-draft';
import { defaultWorkflow, nodeTypes } from '../dev/mock-workflow.js';
import { loopOutcome } from './step-loop.js';
import { loopRounds, runDetail } from './workflow-graph.js';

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

describe('a critic loop', () => {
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
