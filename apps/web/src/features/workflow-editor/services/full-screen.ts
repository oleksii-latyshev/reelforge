import { Context, Data, Effect, Layer, Stream } from 'effect';

export type FullScreenState = 'off' | 'on' | 'unavailable';

class FullScreenRefused extends Data.TaggedError('FullScreenRefused')<{
  readonly cause: unknown;
}> {}

type FullScreenShape = {
  readonly state: Stream.Stream<FullScreenState>;
  readonly toggle: (element: Element) => Effect.Effect<void, FullScreenRefused>;
};

function currentState(): FullScreenState {
  if (!document.fullscreenEnabled) return 'unavailable';
  return document.fullscreenElement ? 'on' : 'off';
}

export class FullScreen extends Context.Service<FullScreen, FullScreenShape>()(
  'workflow-editor/FullScreen',
) {
  static readonly layer = Layer.succeed(FullScreen, {
    state: Stream.suspend(() =>
      Stream.fromEventListener(document, 'fullscreenchange').pipe(
        Stream.map(currentState),
        Stream.prepend([currentState()]),
      ),
    ),
    toggle: (element) =>
      Effect.tryPromise({
        try: () =>
          document.fullscreenElement ? document.exitFullscreen() : element.requestFullscreen(),
        catch: (cause) => new FullScreenRefused({ cause }),
      }),
  });
}
