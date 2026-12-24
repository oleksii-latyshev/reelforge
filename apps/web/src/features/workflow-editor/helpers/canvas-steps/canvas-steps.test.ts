import { describe, expect, it } from 'bun:test';
import type { Job, Step } from '@/core/api';
import { applyEvent } from '@/core/current-job';
import { connections, setLoop, type Workflow } from '@/core/workflow-draft';
import { defaultWorkflow, jobWorkflow, nodeTypes } from '../../../../../dev/mock-workflow';
import { canvasSteps, loopRounds, runDetail, stepLabel } from '.';

function step(overrides: Partial<Step> = {}): Step {
  return {
    name: 'keyframes',
    status: 'pending',
    scenes_done: 0,
    scenes_total: null,
    seconds: null,
    peak_memory_mb: null,
    error: null,
    round: null,
    ...overrides,
  };
}

const measured = step({ status: 'done', seconds: 565, peak_memory_mb: 10854 });

describe('canvasSteps', () => {
  it('names every node of the default workflow and its model from the registry', () => {
    const steps = canvasSteps(defaultWorkflow(), nodeTypes, []);
    expect(steps.map(({ title, subtitle }) => [title, subtitle])).toEqual([
      ['Topic', null],
      ['Script', 'Ollama, Qwen3 8B'],
      ['Keyframes', 'mflux, FLUX.2 klein 4B'],
      ['Depth', 'Depth Anything V2 Small'],
      ['Voice', 'Kokoro'],
      ['Subtitles', 'mlx-whisper'],
      ['Motion', 'Depth parallax, ffmpeg'],
      ['Assemble', null],
    ]);
    expect(steps.every(({ run, cloud }) => run === null && !cloud)).toBe(true);
  });

  it('shows the topic of a job and marks a cloud model', () => {
    const workflow = jobWorkflow('Tides');
    const nodes = workflow.nodes.map((node) =>
      node.id === 'voice' ? { ...node, params: { provider: 'elevenlabs' } } : node,
    );
    const steps = canvasSteps({ ...workflow, nodes }, nodeTypes, []);
    expect(steps[0]?.subtitle).toBe('Tides');
    expect(steps[4]).toMatchObject({ subtitle: 'ElevenLabs', cloud: true });
  });

  it('follows the events of a running job, matching steps to nodes by id', () => {
    const job: Job = {
      id: 'abc',
      topic: 'Tides',
      status: 'running',
      steps: [step()],
      scenes: [],
      video: null,
    };
    function shown(current: Job) {
      const steps = canvasSteps(defaultWorkflow(), nodeTypes, current.steps);
      return steps.find(({ id }) => id === 'keyframes')?.run;
    }
    expect(shown(job)).toEqual({ status: 'pending', detail: 'Waiting' });
    const running = applyEvent(job, { type: 'step', step: step({ status: 'running' }) });
    expect(shown(running)).toEqual({ status: 'running', detail: 'Running' });
    const done = applyEvent(running, { type: 'step', step: measured });
    expect(shown(done)).toEqual({ status: 'done', detail: '9 min 25 s · 10.6 GB' });
  });

  it('still draws a node whose type the registry does not know', () => {
    const node = { id: 'x', type: 'music', params: {}, position: { x: 0, y: 0 } };
    const [drawn] = canvasSteps({ ...defaultWorkflow(), nodes: [node] }, nodeTypes, []);
    expect(drawn).toMatchObject({ title: 'music', subtitle: null });
  });
});

describe('runDetail and stepLabel', () => {
  it('shows only what was measured', () => {
    expect(runDetail(step({ status: 'done' }))).toBe('Done');
    expect(runDetail(step({ status: 'done', seconds: 12 }))).toBe('12 s');
    expect(runDetail(step({ status: 'failed', seconds: 12 }))).toBe('Failed');
  });

  it('counts the scene a running step works on, once the number of scenes is known', () => {
    const running = { status: 'running', scenes_total: 7 } as const;
    expect(runDetail(step({ ...running, scenes_done: 2 }))).toBe('Scene 3 of 7');
    expect(runDetail(step({ ...running, scenes_done: 7 }))).toBe('Scene 7 of 7');
    expect(runDetail(step({ status: 'running' }))).toBe('Running');
  });

  it('says the status in words', () => {
    const [drawn] = canvasSteps(defaultWorkflow(), nodeTypes, [measured]).filter(({ run }) => run);
    expect(drawn && stepLabel(drawn)).toBe(
      'Keyframes, mflux, FLUX.2 klein 4B, Done, 9 min 25 s · 10.6 GB',
    );
  });
});

describe('a critic', () => {
  const critic = {
    id: 'agent',
    type: 'agent',
    params: { provider: 'ollama' },
    position: { x: 0, y: 0 },
  };
  const workflow = { ...defaultWorkflow(), nodes: [critic] };
  const critique = {
    score: 7,
    weakest_scene: 2,
    notes: 'More facts.',
    pass_score: 8,
    passed: false,
  };
  const done = step({ name: 'agent', status: 'done', seconds: 34.2, peak_memory_mb: 6200 });

  it('shows its score and time once it has answered', () => {
    const [drawn] = canvasSteps(workflow, nodeTypes, [done], { agent: critique });
    expect(drawn?.title).toBe('Critic');
    expect(drawn && stepLabel(drawn)).toBe('Critic, Ollama, Qwen3 8B, Done, 7 of 10 · 34 s');
  });

  it('shows how many frames pass', () => {
    const verdict = { round: 1, broken_anatomy: 0, misses_prompt: 0, other_character: null };
    const frames = [
      { scene: 1, ...verdict, passed: true },
      { scene: 2, ...verdict, passed: false },
    ];
    expect(runDetail(done, { frames, passed: false })).toBe('1 of 2 pass · 34 s');
  });

  it('shows its time and memory while its answer is not read', () => {
    expect(runDetail(done)).toBe('34 s · 6.1 GB');
  });
});

const loneCritic = { id: 'agent', type: 'agent', params: {}, position: { x: 480, y: 300 } };
const judged: Workflow = {
  ...defaultWorkflow(),
  nodes: [...defaultWorkflow().nodes, loneCritic],
  edges: [
    ...defaultWorkflow().edges,
    { from: 'script.script', to: 'agent.script', max_rounds: null },
  ],
};

describe('a loop on the canvas', () => {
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
});
