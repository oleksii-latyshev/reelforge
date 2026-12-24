import type { JobModel as Job, StepModel as Step } from '../src/core/api/bindings/openapi';
import type { Workflow } from '../src/core/workflow-draft/types';
import type {
  Critique,
  FrameCritique,
  LoopResult,
} from '../src/features/workflow-editor/services/critique-schemas';

const BEST_SCORE = 10;
const SCORES = [6, 9, 10];
const NOTES =
  'Scene 2 says octopuses are fish; they are molluscs. The hook in scene 1 asks a question ' +
  'the video never answers. Scene 6 ends on a fact instead of a payoff.';

const PROBLEMS = [
  { scene: 6, text: 'ends with a general statement' },
  { scene: 6, text: 'does not end with an answer to the topic' },
  { scene: 2, text: 'says something that is wrong' },
  { scene: 1, text: 'opens without a question or a surprise' },
];

const GOOD = { round: 1, broken_anatomy: 0.12, misses_prompt: 0.08, other_character: 0.02 };
const FRAMES: FrameCritique = {
  frames: [1, 2, 3, 4, 5, 6].map((scene) => {
    if (scene === 3) return { scene, ...GOOD, round: 2, passed: true };
    if (scene === 5) return { scene, ...GOOD, misses_prompt: 0.81, passed: false };
    return { scene, ...GOOD, passed: true };
  }),
  passed: false,
};

function loopOf(
  workflow: Workflow | undefined,
  id: string,
): { rounds: number; critic: string } | null {
  const back = workflow?.edges.find(
    (edge) =>
      edge.max_rounds !== null && (edge.from.startsWith(`${id}.`) || edge.to.startsWith(`${id}.`)),
  );
  if (!back?.max_rounds) return null;
  return { rounds: back.max_rounds, critic: back.from.split('.')[0] ?? '' };
}

function passScore(workflow: Workflow | undefined, critic: string): number {
  const value = workflow?.nodes.find(({ id }) => id === critic)?.params.pass_score;
  return typeof value === 'number' ? value : 8;
}

function loopResult(workflow: Workflow | undefined, critic: string): LoopResult | null {
  const loop = loopOf(workflow, critic);
  if (!loop) return null;
  const pass = passScore(workflow, critic);
  const scores: number[] = [];
  for (const score of SCORES.slice(0, loop.rounds)) {
    scores.push(score);
    if (score >= pass) break;
  }
  const passed = (scores.at(-1) ?? 0) >= pass;
  const best = scores.lastIndexOf(Math.max(...scores)) + 1;
  return { max_rounds: loop.rounds, scores, ended: passed ? 'passed' : 'limit', kept: best };
}

export function firstRound(workflow: Workflow | undefined, id: string): number | null {
  return loopOf(workflow, id) ? 1 : null;
}

export function nextRound(job: Job, workflow: Workflow | undefined, step: Step): Step[] {
  const result = loopResult(workflow, step.name);
  if (step.status !== 'done' || !result || (step.round ?? 1) >= result.scores.length) return [];
  const again = job.steps.filter(({ name }) => loopOf(workflow, name)?.critic === step.name);
  for (const each of again) {
    Object.assign(each, { status: 'pending', round: (step.round ?? 1) + 1 });
  }
  return again;
}

export function critiqueFile(job: Job, workflow: Workflow | undefined, file: string): unknown {
  const [critic, name] = file.split('/');
  const node = workflow?.nodes.find(
    ({ id, type }) => (type === 'agent' || type === 'frame-critic') && id === critic,
  );
  const step = job.steps.find(({ name: id }) => id === critic);
  if (!node || step?.status !== 'done') return null;
  if (node.type === 'frame-critic') return name === 'answer.json' ? FRAMES : null;
  const loop = loopResult(workflow, node.id);
  if (name === 'loop.json') return loop;
  if (name !== 'answer.json') return null;
  const pass = passScore(workflow, node.id);
  const score = loop ? (loop.scores[(loop.kept ?? 1) - 1] ?? 6) : 7;
  const answer: Critique = {
    score,
    weakest_scene: 6,
    problems: PROBLEMS.slice(0, BEST_SCORE - score),
    notes: NOTES,
    pass_score: pass,
    passed: score >= pass,
  };
  return answer;
}

export const RESUMES_FROM = { retry: 'failed', review: 'waiting' } as const;

export function startStatus(workflow: Workflow | undefined, id: string): 'running' | 'waiting' {
  const review = workflow?.nodes.some((node) => node.id === id && node.type === 'review');
  return review ? 'waiting' : 'running';
}
