import { describe, expect, it } from 'bun:test';
import { Effect, Exit, Layer } from 'effect';
import { Api, type ApiRequest } from '@/core/api';
import { CritiqueService } from '../services/critique-service';

const ANSWER = { score: 7, weakest_scene: 2, notes: 'More.', pass_score: 9, passed: false };
const LOOP = { max_rounds: 3, scores: [7], ended: null, kept: null };

function read(files: Record<string, unknown>, isLooped: boolean) {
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
    return yield* critiques.read('job-1', 'critic', isLooped);
  }).pipe(Effect.provide(CritiqueService.layer.pipe(Layer.provide(api))));
  return { paths, exit: Effect.runPromiseExit(program) };
}

describe('CritiqueService', () => {
  it('reads only the answer of a critic without a loop', async () => {
    const { paths, exit } = read({ 'answer.json': ANSWER }, false);

    expect(await exit).toEqual(Exit.succeed(ANSWER));
    expect(paths).toEqual(['/api/jobs/job-1/files/critic/answer.json']);
  });

  it('adds how the loop went to a looping critic', async () => {
    const { exit } = read({ 'answer.json': ANSWER, 'loop.json': LOOP }, true);

    expect(await exit).toEqual(Exit.succeed({ ...ANSWER, loop: LOOP }));
  });

  it('fails with a tagged error when a file is missing or not a critique', async () => {
    const missing = await read({ 'answer.json': ANSWER }, true).exit;
    const wrong = await read({ 'answer.json': { score: 'seven' } }, false).exit;

    expect(JSON.stringify(missing)).toContain('ApiError');
    expect(JSON.stringify(wrong)).toContain('ApiDecodeError');
  });
});
