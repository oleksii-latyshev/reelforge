import { Effect, Stream } from 'effect';
import { AsyncResult, Atom } from 'effect/reactivity';
import { say } from '../helpers/editor-state';
import { FullScreen, type FullScreenState } from '../services/full-screen';
import { editorAtom } from './editor';
import { editorRuntime } from './runtime';

const stateAtom = Atom.setIdleTTL(
  editorRuntime.atom(Stream.unwrap(Effect.map(FullScreen, ({ state }) => state))),
  0,
);

export const fullScreenAtom = Atom.make((get): FullScreenState => {
  const state = get(stateAtom);
  return AsyncResult.isSuccess(state) ? state.value : 'unavailable';
});

export const toggleFullScreenAtom = Atom.keepAlive(
  editorRuntime.fn(
    Effect.fn('toggleFullScreen')(function* (input: {
      readonly canvas: string;
      readonly element: Element;
    }) {
      const fullScreen = yield* FullScreen;
      yield* fullScreen
        .toggle(input.element)
        .pipe(
          Effect.catchTag('FullScreenRefused', () =>
            Atom.update(editorAtom(input.canvas), (state) =>
              say(state, 'The browser did not allow the full screen.'),
            ),
          ),
        );
    }),
  ),
);
