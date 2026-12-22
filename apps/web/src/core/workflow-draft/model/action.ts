import { type Cause, Effect } from 'effect';
import { Atom } from 'effect/reactivity';
import type { DraftFailure } from '../errors';

export type Place = 'name' | 'dialog' | 'leave';

export type Action = {
  readonly turn: number;
  readonly busy: boolean;
  readonly failure: Cause.Cause<DraftFailure> | null;
  readonly said: string;
};

export type Outcome = {
  readonly done?: string;
  readonly onDone?: (() => void) | undefined;
  readonly isLatestWins?: boolean;
};

const IDLE: Action = { turn: 0, busy: false, failure: null, said: '' };

export const actionAtom = Atom.family((_: Place) => Atom.make<Action>(IDLE));

export const resetActionAtom = Atom.writable(
  () => null,
  (context, place: Place) => {
    const { turn } = context.get(actionAtom(place));
    context.set(actionAtom(place), { ...IDLE, turn: turn + 1 });
  },
);

export function inPlace<R>(
  place: Place,
  { done = '', onDone, isLatestWins = false }: Outcome,
  task: Effect.Effect<unknown, DraftFailure, R>,
) {
  return Effect.gen(function* () {
    const atom = actionAtom(place);
    const before = yield* Atom.get(atom);
    if (before.busy && !isLatestWins) {
      yield* Atom.set(atom, { ...before, said: '' });
      return;
    }
    const turn = before.turn + 1;
    yield* Atom.set(atom, { turn, busy: true, failure: null, said: '' });
    function finish(patch: Partial<Action>) {
      return Effect.gen(function* () {
        const state = yield* Atom.get(atom);
        if (state.turn !== turn) return false;
        yield* Atom.set(atom, { ...state, ...patch, busy: false });
        return true;
      });
    }
    yield* task.pipe(
      Effect.matchCauseEffect({
        onFailure: (failure) => finish({ failure }),
        onSuccess: () =>
          finish({ said: done }).pipe(
            Effect.tap((isShown) => Effect.sync(() => isShown && onDone?.())),
          ),
      }),
    );
  });
}
