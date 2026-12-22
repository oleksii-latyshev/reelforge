# Effect in the web app

The web app uses [Effect](https://effect.website) 4 for every side effect, every boundary and all
shared state. React renders atoms; it does not orchestrate async work. The landing page does not
use Effect ([`LANDING.md`](LANDING.md)).

Versions: `effect` and `@effect/atom-react` are pinned to the same exact version in
`apps/web/package.json`; the two are released together and upgraded together. Atoms come from
`effect/reactivity`.

`bun run check:effect` runs `@effect/language-service` diagnostics in strict mode. The service loads
the TypeScript JS API through `require("typescript")`. `apps/web` depends on `typescript` 6.x for
it (`scripts/typescript-6.cjs` points the service at that copy, because the root is on 7) and on
`typescript-native` (TypeScript 7) for `check-types`, so type checking itself runs on 7
(CODE_REQUIREMENTS › Tooling).

The compiling reference is the pilot feature `src/features/saved-workflows` with `src/core/api`;
copy from there. Snippets below are trimmed. Effect 4 differs from Effect 3 and from most examples
on the web: check `node_modules/effect/AGENTS.md` and the `.d.ts` files before using an API that is
not yet in this repository (`effect` skill).

## 1. Where Effect is used

| Concern | Tool | Lives in |
| :--- | :--- | :--- |
| Calling the API | `Api` service + `requestJson` + Schema decode | `core/api` |
| Validating outside data (HTTP bodies, SSE events, imported workflow files, `localStorage`) | `Schema` | `core/api/schemas`, feature `services/` |
| Job progress | `Stream.callback` over `EventSource` | `core/job-events` |
| Errors | `Schema.TaggedError` (decoded from the API), `Data.TaggedError` (internal) | where they are raised |
| Dependencies | `Context.Service` + `Layer` | `services/`, `core/*` |
| Resources (event sources, listeners, timers) | `Effect.acquireRelease`, `Layer.effect` with `Scope` | `core/*` |
| Timeouts, retries | `Effect.timeout`, `Effect.retry` + `Schedule` | services |
| State shown by React | `Atom` (`effect/reactivity`) on a feature runtime | feature `model/` |

Pure calculations (graph edits, layout, address parsing) stay plain TypeScript functions in
`helpers/`. Do not wrap a pure function in `Effect.sync` to look consistent.

## 2. Services

A service is a class key with a shape type, a live layer and, in tests, a test layer.

```ts
import { Context, Effect, Layer } from 'effect';
import { Api, type ApiFailure, requestJson, requestUnit, SavedWorkflowSchema } from '@/core/api';
import type { SavedWorkflow } from '@/core/api';

type SavedWorkflowsServiceShape = {
  readonly get: (savedId: string) => Effect.Effect<SavedWorkflow, ApiFailure>;
  readonly remove: (savedId: string) => Effect.Effect<void, ApiFailure>;
};

export class SavedWorkflowsService extends Context.Service<
  SavedWorkflowsService,
  SavedWorkflowsServiceShape
>()('core/workflow-draft/SavedWorkflowsService') {
  static readonly layer = Layer.effect(
    SavedWorkflowsService,
    Effect.gen(function* () {
      const api = yield* Api;
      return {
        get: (savedId) =>
          requestJson(api, { method: 'GET', path: `/api/workflows/${savedId}` }, SavedWorkflowSchema),
        remove: (savedId) => requestUnit(api, { method: 'DELETE', path: `/api/workflows/${savedId}` }),
      };
    }),
  );
}
```

Rules:

- The key string is `<layer>/<module>/<ServiceName>`; it is the runtime identity, so it is unique.
- Service methods return `Effect`s with **every** failure in the error channel. A method that cannot
  fail has `never` there.
- A service depends on other services by yielding them inside its `layer`, not by importing their
  implementations.
- Name multi-step methods with `Effect.fn('Service.method')(function* (...) { ... })` so they show up
  as spans in traces.
- A method without arguments that asks the server is wrapped in `Effect.suspend`, so every run asks
  again instead of replaying one answer.
- Every service has a test layer (`Layer.succeed(Service, { ... })`) written in the test that needs
  it. Fake only edges (`Api`, `EventSource`, timers); never fake a service you are testing.

## 3. Errors

- Errors from the API are **decoded**, not guessed: `core/api` decodes a non-2xx body with
  `ApiErrorSchema` (the generated `ApiError` binding: `code` + `message`) into a
  `Schema.TaggedError`. A body that does not decode becomes `ApiDecodeError`; a request that never
  reached the server becomes `ApiUnreachable`. Never a bare string.
- Internal errors are `Data.TaggedError` classes with the data needed to recover:

  ```ts
  export class WorkflowFileUnreadable extends Data.TaggedError('WorkflowFileUnreadable')<{
    readonly fileName: string;
  }> {}
  ```

- Handle errors by tag (`Effect.catchTag('ApiError', …)`, `Effect.catchTags({ … })`) or by the
  `code` field of `ApiError`. Never match on `message` text.
- `throw` is not used in feature, screen or core code. A thrown exception inside an Effect is a
  defect (a bug), reported as such, not a recoverable error.
- The message shown to the user is chosen in the UI from the error tag or code (`helpers/`). The
  API's `message` is already written for the user and may be shown as it is.

## 4. Schemas and generated bindings

Python models that cross HTTP are exported to TypeScript from the API's OpenAPI document into
`src/core/api/bindings/` ([`BACKEND.md`](BACKEND.md) §4). Bindings are types only; the runtime check
is an Effect Schema written beside them in `core/api/schemas/`, and the compiler proves the two
agree:

```ts
import { Schema } from 'effect';
import type { SavedWorkflowSummary } from '../bindings';
import { bindingSchema } from './binding-schema';

export const SavedWorkflowSummarySchema = bindingSchema<SavedWorkflowSummary>()(
  Schema.Struct({
    id: Schema.String,
    name: Schema.String,
    updated_at: Schema.String,
  }),
);
```

`bindingSchema<T>()` only accepts a schema whose decoded type is exactly `T` (readonly modifiers
aside), so a Python change that regenerates a binding breaks the TypeScript build until the schema
follows. The schema mirrors the binding, so it is as loose as the binding; to narrow a value for the
UI, branch in a `helpers/` function. Bounds the UI relies on (name length, positive scene numbers)
are added as Schema checks, mirroring the Pydantic validation.

## 5. State: atoms

Atoms are the state layer. Each slice with services builds its runtime in `model/runtime.ts` from
its own service layers on top of `CoreLive` (all `core/*` live layers, exported by
`@/core/runtime`). When the services belong to a core slice, that slice exports the runtime and the
features build their atoms on it (`draftRuntime` of `core/workflow-draft`):

```ts
import { Layer } from 'effect';
import { Atom } from 'effect/reactivity';
import { CoreLive } from '@/core/runtime';
import { SavedWorkflowsService } from '../services/saved-workflows-service';

export const runtime = Atom.runtime(SavedWorkflowsService.layer.pipe(Layer.provide(CoreLive)));
```

All runtimes share one layer memo map, so `CoreLive` is built **once** for the whole app however
many feature runtimes use it. The type checker proves each runtime has every service it needs; a
missing layer is a compile error, not a runtime surprise. Features never import `app/`; `app/` only
mounts the single `RegistryProvider`.

Atoms are declared in `model/atoms.ts`:

```ts
const SAVED_WORKFLOWS = ['saved-workflows'];

export const savedListAtom = runtime
  .atom(
    Effect.gen(function* () {
      const service = yield* SavedWorkflowsService;
      return yield* service.list;
    }),
  )
  .pipe(Atom.runtime.withReactivity(SAVED_WORKFLOWS));

export const removeSavedAtom = runtime
  .fn(
    Effect.fn('removeSaved')(function* (savedId: string) {
      const service = yield* SavedWorkflowsService;
      yield* service.remove(savedId);
    }),
    { reactivityKeys: SAVED_WORKFLOWS },
  )
  .pipe(Atom.keepAlive);
```

Components use the hooks from `@effect/atom-react`:

```tsx
export function SavedRows() {
  const saved = useAtomValue(savedListAtom);
  const remove = useAtomSet(removeSavedAtom);
  return AsyncResult.match(saved, {
    onInitial: () => <ListPlaceholder />,
    onFailure: (failure) => <SavedError cause={failure.cause} />,
    onSuccess: ({ value }) => <SavedRows rows={value} onRemove={remove} />,
  });
}
```

Rules:

- Remote data → `runtime.atom(effect)`; commands → `runtime.fn(effect, { reactivityKeys })`;
  shared local state → `Atom.make(initial)`; derived state → `Atom.make((get) => …)`.
- Invalidation is declared with reactivity keys, never by manually re-fetching after a command.
- Parametrised state uses `Atom.family((id) => …)`.
- Every command (`runtime.fn`) declares its lifetime. The registry drops an atom shortly after
  nothing reads it and interrupts its running effect, so a command started from a dialog that then
  closes would never finish. Commands are `Atom.keepAlive`; only a command that must stop with its
  screen uses `Atom.setIdleTTL`. `bun run check:conventions` enforces this.
- State read by code outside React (the address bar sync in `app/`) is read from the shared registry
  exported by `@/core/runtime`. Never keep a second copy of a value.
- Components never call `Effect.run*`. Only `app/` and tests run Effects directly; the Biome plugin
  `no-effect-run` enforces it.

## 6. Resources and streams

Anything that must be closed is acquired with `Effect.acquireRelease` inside a scope, so cleanup is
guaranteed on success, failure and interruption (an atom unmounting interrupts its fiber):

```ts
function jobEvents(jobId: string): Stream.Stream<JobEvent, JobStreamFailure> {
  return Stream.callback<JobEvent, JobStreamFailure>((queue) =>
    Effect.acquireRelease(
      Effect.sync(() => openJobEventSource(jobId, queue)),
      (source) => Effect.sync(() => source.close()),
    ),
  );
}
```

A `Stream` can back an atom directly (`runtime.atom(stream)`); React re-renders on each element.
It replaces `useEffect` subscriptions and `let isCurrent = true` cancellation flags. Each event is
decoded with its Schema before it reaches the queue.

## 7. Testing

Behaviour tests drive the real atoms in a fresh registry and replace the feature runtime's layer.
Keep the real feature service and fake only the edge (`Api`); no DOM. Replacing `runtime.layer`
replaces everything it provided, so add `Reactivity.layer` back or `reactivityKeys` fail with
"Service not found":

```ts
test('removing a saved workflow refreshes the list', async () => {
  const registry = AtomRegistry.make({
    initialValues: [
      [
        runtime.layer,
        SavedWorkflowsService.layer.pipe(
          Layer.provide(fakeApi([{ id: 'a', name: 'Night' }])),
          Layer.provideMerge(Reactivity.layer),
        ),
      ],
    ],
  });
  registry.mount(savedListAtom);

  registry.set(removeSavedAtom, 'a');
  await Effect.runPromise(AtomRegistry.getResult(registry, removeSavedAtom));

  const list = await Effect.runPromise(
    AtomRegistry.getResult(registry, savedListAtom, { suspendOnWaiting: true }),
  );
  expect(list).toEqual([]);
});
```

`getResult` on a command atom fails the Effect when the command failed; use `Effect.runPromiseExit`
when the test is about the failure. Pure helpers keep plain `bun test` unit tests with no Effect.
Time-dependent services run under `TestClock` from `effect/testing`.

## 8. Not allowed

- `Promise` chains, `async` functions or `try/catch` in app, screen, feature or core code.
- `fetch` or `EventSource` outside `core/api` and `core/job-events`.
- `Effect.run*` outside `app/` and tests.
- `as` casts on decoded data, `any`, non-null `!`.
- Errors as strings in state; `Error` subclasses other than tagged errors.
- `useEffect` + `useState` to load or mirror remote data.
