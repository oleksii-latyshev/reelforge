import { describe, expect, it } from 'bun:test';
import { Effect, Exit, Layer } from 'effect';
import { Api, type ApiRequest } from '@/core/api';
import type { Judged } from '../helpers/finished-critics';
import { CritiqueService } from '../services/critique-service';

const ANSWER = { score: 7, weakest_scene: 2, notes: 'More.', pass_score: 9, passed: false };
const LOOP = { max_rounds: 3, scores: [7], ended: null, kept: null };

function read(files: Record<string, unknown>, judged: Judged) {
  const paths: string[] = [];
  const api = Layer.succeed(Api, {
    request: ({ path }: ApiRequest) =>
      Effect.sync(() => {
        paths.push(path);
        const file = files[path.split('/').at(-1) ?? ''];
        const missing = { code: 'job_file_not_found', message: 'This file does not exist.' };
        return file
          ? { status: 200, text: JSON.stringify(file) }
          : { status: 404, text: JSON.stringify(missing) };
      }),
  });
  const program = Effect.gen(function* () {
    const critiques = yield* CritiqueService;
    return yield* critiques.read('job-1', 'critic', judged);
  }).pipe(Effect.provide(CritiqueService.layer.pipe(Layer.provide(api))));
  return { paths, exit: Effect.runPromiseExit(program) };
}

describe('CritiqueService', () => {
  it('reads only the answer of a critic without a loop', async () => {
    const { paths, exit } = read({ 'answer.json': ANSWER }, 'script');

    expect(await exit).toEqual(Exit.succeed(ANSWER));
    expect(paths).toEqual(['/api/jobs/job-1/files/critic/answer.json']);
  });

  it('reads the problems a critic found', async () => {
    const problems = [{ scene: 2, text: 'repeats an earlier scene' }];
    const { exit } = read({ 'answer.json': { ...ANSWER, problems } }, 'script');

    expect(await exit).toEqual(Exit.succeed({ ...ANSWER, problems }));
  });

  it('adds how the loop went to a looping critic', async () => {
    const { exit } = read({ 'answer.json': ANSWER, 'loop.json': LOOP }, 'looped-script');

    expect(await exit).toEqual(Exit.succeed({ ...ANSWER, loop: LOOP }));
  });

  it('reads one verdict per frame from a frame critic', async () => {
    const verdict = { broken_anatomy: 0.1, misses_prompt: 0.8, other_character: null };
    const frames = [{ scene: 1, round: 2, ...verdict, passed: false }];
    const answer = { frames, passed: false };
    const { paths, exit } = read({ 'answer.json': answer }, 'frames');

    expect(await exit).toEqual(Exit.succeed(answer));
    expect(paths).toHaveLength(1);
  });

  it('fails with a tagged error when a file is missing or not a critique', async () => {
    const missing = await read({ 'answer.json': ANSWER }, 'looped-script').exit;
    const wrong = await read({ 'answer.json': { score: 'seven' } }, 'script').exit;

    expect(JSON.stringify(missing)).toContain('ApiError');
    expect(JSON.stringify(wrong)).toContain('ApiDecodeError');
  });
});
