import { Effect } from 'effect';
import { AsyncResult, Atom } from 'effect/reactivity';
import { currentJobAtom } from '@/core/current-job';
import { changedAtom, loadedAtom } from '@/core/workflow-draft';
import { type FinishedCritic, finishedCritics } from '../helpers/finished-critics';
import type { Critique } from '../services/critique-schemas';
import { CritiqueService } from '../services/critique-service';
import { editorRuntime } from './runtime';

const read = Effect.fn('readCritique')(function* ({ jobId, nodeId, isLooped }: FinishedCritic) {
  const critiques = yield* CritiqueService;
  return yield* critiques.read(jobId, nodeId, isLooped);
});

const critiqueAtom = Atom.family((critic: FinishedCritic) =>
  Atom.setIdleTTL(editorRuntime.atom(read(critic)), 0),
);

export const critiquesAtom = Atom.make((get): Readonly<Record<string, Critique>> => {
  const view = get(currentJobAtom);
  const loaded = get(loadedAtom);
  if (view.kind !== 'job' || !loaded || get(changedAtom)) return {};
  const wanted = finishedCritics(view.job.id, loaded.workflow, view.job.steps);
  return Object.fromEntries(
    wanted.flatMap((critic) => {
      const answer = get(critiqueAtom(critic));
      return AsyncResult.isSuccess(answer) ? [[critic.nodeId, answer.value] as const] : [];
    }),
  );
});
