import { describe, expect, it } from 'bun:test';
import type { Step } from '@/core/api';
import { setLoop, type Workflow } from '@/core/workflow-draft';
import { defaultWorkflow, nodeTypes } from '../../../../../dev/mock-workflow';
import { finishedCritics } from '.';

const critic = { id: 'agent', type: 'agent', params: {}, position: { x: 0, y: 0 } };
const judged: Workflow = {
  ...defaultWorkflow(),
  nodes: [...defaultWorkflow().nodes, critic],
  edges: [
    ...defaultWorkflow().edges,
    { from: 'script.script', to: 'agent.script', max_rounds: null },
  ],
};

function step(status: Step['status']): Step {
  return {
    name: 'agent',
    status,
    scenes_done: 0,
    scenes_total: null,
    seconds: 34,
    peak_memory_mb: null,
    error: null,
  };
}

describe('finishedCritics', () => {
  it('lists only a critic that is done, with its time and whether it loops', () => {
    expect(finishedCritics('job-1', judged, [step('running')])).toEqual([]);
    expect(finishedCritics('job-1', judged, [step('done')])).toEqual([
      { jobId: 'job-1', nodeId: 'agent', seconds: 34, judged: 'script' },
    ]);
    const looped = setLoop(judged, nodeTypes, 'agent', 3);
    expect(finishedCritics('job-1', looped, [step('done')])[0]?.judged).toBe('looped-script');
  });

  it('knows a critic that judges frames', () => {
    const frames = { ...judged, nodes: [{ ...critic, type: 'frame-critic' }] };
    expect(finishedCritics('job-1', frames, [step('done')])[0]?.judged).toBe('frames');
  });
});
