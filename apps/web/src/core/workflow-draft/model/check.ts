import { Effect, Fiber, Option } from 'effect';
import { AsyncResult, Atom } from 'effect/reactivity';
import { meaning } from '../helpers/identity';
import { missing, problemLine } from '../helpers/problems';
import { WorkflowService } from '../services/workflow-service';
import type { LoadedWorkflow, Workflow } from '../types';
import { loadedAtom } from './draft';
import { draftRuntime } from './runtime';

const NONE: readonly string[] = [];

const meaningAtom = Atom.make((get) => {
  const loaded = get(loadedAtom);
  return loaded && meaning(loaded.workflow);
});

function finishingEvenWhenSuperseded<A, E, R>(request: Effect.Effect<A, E, R>) {
  return Effect.forkDetach(request).pipe(Effect.flatMap(Fiber.join));
}

const checking = Effect.fn('checkWorkflow')(function* (key: string, workflow: Workflow) {
  const workflows = yield* WorkflowService;
  const check = yield* finishingEvenWhenSuperseded(workflows.check(workflow));
  return { key, check };
});

const answerAtom = Atom.keepAlive(
  draftRuntime.atom((get) => {
    const key = get(meaningAtom);
    const loaded = get.once(loadedAtom);
    return key === null || !loaded ? Effect.never : checking(key, loaded.workflow);
  }),
);

const answeredAtom = Atom.make((get) => Option.getOrNull(AsyncResult.value(get(answerAtom))));

export const checkAtom = Atom.make((get) => get(answeredAtom)?.check ?? null);

const currentCheckAtom = Atom.make((get) => {
  const answer = get(answeredAtom);
  return answer && answer.key === get(meaningAtom) ? answer.check : null;
});

export const problemAtom = Atom.make((get) => {
  const loaded = get(loadedAtom);
  return (
    loaded &&
    (problemLine(loaded.workflow, loaded.types) ??
      get(currentCheckAtom)?.problems[0]?.message ??
      null)
  );
});

function firstMissing({ workflow, types }: LoadedWorkflow): string | undefined {
  const needs = missing(workflow, types);
  return workflow.nodes.find(({ id }) => needs.has(id))?.id;
}

export const unreadyAtom = Atom.make((get) => {
  const loaded = get(loadedAtom);
  return loaded && (firstMissing(loaded) ?? get(currentCheckAtom)?.problems[0]?.node ?? null);
});

export const unusedAtom = Atom.make((get) => get(checkAtom)?.unused ?? NONE);
