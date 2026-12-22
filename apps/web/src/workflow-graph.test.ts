import { describe, expect, it } from 'bun:test';
import type { Job, Step } from '@/core/api';
import { applyEvent } from '@/core/current-job';
import { defaultWorkflow, jobWorkflow, nodeTypes } from '../dev/mock-workflow.js';
import type { Workflow } from './api.js';
import {
  canvasSteps,
  connections,
  fitViewport,
  freeArea,
  MIN_READABLE_ZOOM,
  reveal,
  runDetail,
  STEP_HEIGHT,
  stepLabel,
} from './workflow-graph.js';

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
const pairs = (workflow: Workflow, selected: string | null = null) =>
  connections(workflow, selected).map(({ id }) => id);

describe('canvasSteps', () => {
  it('names every node of the default workflow and its model from the registry', () => {
    const steps = canvasSteps(defaultWorkflow(), nodeTypes, []);
    expect(steps.map(({ title, subtitle }) => [title, subtitle])).toEqual([
      ['Topic', null],
      ['Script', 'Ollama, Qwen3 8B'],
      ['Keyframes', 'mflux, FLUX.1 schnell'],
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
    const shown = (current: Job) =>
      canvasSteps(defaultWorkflow(), nodeTypes, current.steps).find(({ id }) => id === 'keyframes')
        ?.run;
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
      'Keyframes, mflux, FLUX.1 schnell, Done, 9 min 25 s · 10.6 GB',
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

  it('shows its time and memory while its answer is not read', () => {
    expect(runDetail(done)).toBe('34 s · 6.1 GB');
  });
});

describe('connections', () => {
  it('leaves out what a longer path implies', () => {
    expect(pairs(defaultWorkflow())).toEqual([
      'topic-script',
      'script-keyframes',
      'keyframes-depth',
      'script-voice',
      'voice-subtitles',
      'depth-motion',
      'voice-motion',
      'motion-assemble',
      'subtitles-assemble',
    ]);
  });

  it('shows every connection of the selected step', () => {
    expect(pairs(defaultWorkflow(), 'assemble')).toEqual(
      expect.arrayContaining(['script-assemble', 'voice-assemble']),
    );
    expect(pairs(defaultWorkflow(), 'script')).toHaveLength(13);
  });

  it('keeps a loop back and does not follow it', () => {
    const workflow = defaultWorkflow();
    const back = { from: 'motion.clips', to: 'keyframes.notes', max_rounds: 3 };
    const looped = { ...workflow, edges: [...workflow.edges, back] };
    expect(pairs(looped)).toEqual([...pairs(workflow), 'motion-keyframes']);
  });
});

describe('fitViewport', () => {
  const { nodes } = defaultWorkflow();

  it('centres a graph that fits', () => {
    const { x, y, zoom } = fitViewport(nodes, STEP_HEIGHT.run, { width: 2000, height: 800 });
    expect(zoom).toBe(1);
    expect([x, y]).toEqual([312, 152]);
  });

  it('starts at the left when the whole graph would be too small to read', () => {
    const { x, zoom } = fitViewport(nodes, STEP_HEIGHT.run, { width: 343, height: 500 });
    expect([x, zoom]).toEqual([32, MIN_READABLE_ZOOM]);
  });

  it('survives an empty workflow', () => {
    expect(fitViewport([], STEP_HEIGHT.idle, { width: 100, height: 100 }).zoom).toBe(1);
  });
});

describe('reveal', () => {
  const free = freeArea({ width: 1400, height: 600 });
  const viewport = { x: 0, y: 0, zoom: 1 };

  it('leaves the graph where it is when the step is already visible', () => {
    expect(reveal({ x: 500, y: 200 }, 96, viewport, free)).toEqual(viewport);
  });

  it('moves a step out from under the panel, and back in from the left', () => {
    expect(reveal({ x: 1200, y: 200 }, 96, viewport, free).x).toBe(1080 - 16 - 176 - 1200);
    expect(reveal({ x: -50, y: 200 }, 96, viewport, free).x).toBe(66);
  });

  it('keeps a step below the editing bar', () => {
    expect(reveal({ x: 500, y: -100 }, 96, viewport, free).y).toBe(172);
  });

  it('moves a step above the sheet on a phone', () => {
    const phone = freeArea({ width: 340, height: 500 });
    expect(phone).toEqual({ width: 340, height: 200 });
    expect(reveal({ x: 20, y: 300 }, 96, viewport, phone).y).toBe(200 - 16 - 96 - 300);
  });
});
