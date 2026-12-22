// A critic's answer and its loop, read from the job's files (docs/architecture/pipeline.md › Agents).

import { fileUrl } from '@/core/api';

/** `answer.json` of a critic: its score, of 10, and what to change. */
export type Critique = {
  score: number;
  weakest_scene: number;
  notes: string;
  pass_score: number;
  passed: boolean;
  /** `loop.json`, for a critic that sends its notes back. */
  loop?: LoopResult;
};

/** How a critic loop went: every round's score, why it ended and the round whose script is kept. */
export type LoopResult = {
  max_rounds: number;
  scores: number[];
  ended: 'passed' | 'limit' | null;
  kept: number | null;
};

async function request<T>(path: string): Promise<T> {
  const response = await fetch(path);
  if (!response.ok) throw new Error(`The API answered with error ${response.status}.`);
  return (await response.json()) as T;
}

/** A critic's answer and, if it is in a loop, how the loop went. */
export async function getCritique(
  jobId: string,
  nodeId: string,
  inLoop: boolean,
): Promise<Critique> {
  const answer = request<Critique>(fileUrl(jobId, `${nodeId}/answer.json`));
  if (!inLoop) return answer;
  const loop = request<LoopResult>(fileUrl(jobId, `${nodeId}/loop.json`));
  return { ...(await answer), loop: await loop };
}
