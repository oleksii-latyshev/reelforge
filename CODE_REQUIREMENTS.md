# CODE_REQUIREMENTS.md

How code in this repository is written. *What* Reelforge does and *why* is in
[`docs/product/vision.md`](docs/product/vision.md), [`docs/product/roadmap.md`](docs/product/roadmap.md)
and [`docs/architecture/`](docs/architecture). This file is the short normative form; the reasoning
and examples are in `docs/engineering/`:

- [`FRONTEND.md`](docs/engineering/FRONTEND.md): web app layers, feature anatomy, React and UI rules
- [`EFFECT.md`](docs/engineering/EFFECT.md): services, errors, schemas, atoms, streams, tests
- [`BACKEND.md`](docs/engineering/BACKEND.md): Python modules, layers, errors, generated bindings
- [`LANDING.md`](docs/engineering/LANDING.md): landing page layers, scripts and styles
- [`TESTING.md`](docs/engineering/TESTING.md): unit, behaviour, pipeline and E2E patterns

The bar: a reviewer signs off without a follow-up conversation.

## Principles

- **English only.** Everything in the repository is English: code, identifiers, UI copy, docs,
  diagrams, test names, commit messages and branch names.
- **Self-describing code, no comments.** Source and config files carry no comments, and Python
  carries no docstrings. A name says what a value or function is. When a line needs a *why* (an
  MLX quirk, a vendor limit, a case that looks wrong), extract it into a function or constant whose
  name says it (`unload_before_next_model()`, `KOKORO_SAMPLE_RATE_HZ`) or into a test whose name
  states the rule. Product constraints belong in `docs/`, not beside the code. Only tool directives
  remain, and they carry their reason as data: `biome-ignore lint/...: <reason>`,
  `# noqa: <code>` with the reason in the rule's name, `# type: ignore[<code>]`. A shebang, the
  `# /// script` block of a standalone uv script and the version after a pinned GitHub action are
  data, not comments. Generated files are exempt. (`bun run check:conventions`.)
- **KISS.** The simplest code that meets the requirement and reads top to bottom. No speculative
  options, layers or generics (YAGNI); add them with the second real use.
- **DRY of knowledge, not of lines.** Every rule, number and type has one source of truth (Python
  owns jobs, workflows and their rules; TypeScript types for the HTTP API are generated from it;
  schemas pair with bindings; copy lives in one helper). Two similar-looking pieces of code that
  change for different reasons stay separate.
- **SOLID, as it applies here:**
  - *Single responsibility*: one job per file, function, component, service and Python module; a
    name that needs "and" is two things.
  - *Open/closed*: new behaviour arrives as a new adapter or variant (a provider implementing a
    port, a new node type in the registry, a new union case handled exhaustively), not as flags
    inside existing code.
  - *Liskov*: every implementation of a port or service (test fakes included) honours the same
    contract: same errors, same invariants.
  - *Interface segregation*: service shapes and Python ports stay small and specific to their
    caller; no catch-all `Api` objects.
  - *Dependency inversion*: web features depend on `Context.Service` keys; Python services depend
    on `Protocol` ports. Concrete layers and adapters are chosen only in runtimes (web) and in the
    composition root `app.py` (Python).
- **Every web feature explains its flow.** Each feature folder has a `flow.md` with a Mermaid
  `sequenceDiagram` of its data flow (user → component → atoms → service → `Api` → route → Python
  service → store or provider), updated in the same change that alters the flow.

## 1. Where code lives

```text
apps/web/src/
  main.tsx      entry
  app/          composition root: providers, shell, the global stylesheet
  screens/      one folder per screen; composes features
  features/     user-facing capabilities; never import each other
  core/         app-wide capabilities without UI: api (+ generated bindings), runtime, events
  shared/       product-agnostic: ui kit, pure helpers
apps/api/reelforge/
  app.py        composition root: builds adapters and services, mounts routers
  core/         ApiError, database, settings, clock, process runner
  modules/      one package per module: domain · ports · service · infra · routes · errors ·
                contracts (BACKEND.md §1)
  shared/       product-agnostic pure helpers
apps/landing/src/
  pages/        Astro routes; compose sections only
  app/          page boot, the global stylesheet
  sections/     one folder per band of the page; never import each other
  core/         page-wide capabilities without markup: sound, recorded runs, DOM access
  shared/       product-agnostic: ui kit, pure helpers
```

- Imports go down only: `app → screens → features → core → shared` (web),
  `pages → app → sections → core → shared` (landing) and `app → modules → core → shared` (API). Features and sections never import each
  other; a screen or page composes them. What two of them share moves to `core/` or `shared/`.
- Each feature, section and core module has one public `index.ts` with explicit named exports.
  Other layers import only that (`@/features/saved-workflows`), never a deep path. No other
  barrels, no `export *`.
- Inside a feature, imports are relative. Across layers, imports use `@/…`.
- Feature anatomy: `components/<name>/index.tsx` (+ `helpers.ts`, `constants.ts`, `types.ts`,
  `styles.ts`), `helpers/<name>/index.ts` (+ `<name>.test.ts`), `model/` (runtime and atoms),
  `services/` (Effect services), `tests/` (behaviour tests), `flow.md` (sequence diagram).
  Create a file only when it has content.
- Python: one package per module under `modules/`, layered inside; routes are thin; `domain` is pure.
- **Python owns jobs, workflows and their rules.** The web app renders results and captures input.
  A rule the UI needs without a round trip lives once in a feature `helpers/` and names its Python
  counterpart.
- The Python API, the web app and the landing page are fully on these layers; no code lives outside
  them.

## 2. Style

### TypeScript (web and landing)

- Named functions are declared with `function`, never `const f = () =>`. Arrow functions are for
  inline callbacks only. (Biome plugin `function-declarations`.)
- Types are declared with `type`, never `interface`. No `enum`: use string-literal unions.
- Named exports only; no default exports (except where a tool requires one, e.g. config files).
- `strict`; no `any`, no non-null `!`, no `as` to silence the compiler. Outside data is `unknown`
  until decoded by a Schema.
- Discriminated unions over boolean flags; make illegal states unrepresentable. Branch on unions
  exhaustively (`switch` + `Match` or `satisfies never`).
- Immutable data: `readonly` fields in service shapes and domain types; never mutate state.
- Units in names: `durationMs`, `sampleRateHz`, `widthPx`, `createdAt`.
- Fields that cross HTTP stay `snake_case` as generated; do not rename them.
- Guard clauses over nesting. More than ~4 parameters → an options object.
- Names: `camelCase` values and functions, `PascalCase` types, components, services and errors,
  `SCREAMING_SNAKE_CASE` module constants, `kebab-case` files and folders. Booleans read as
  assertions (`isRunning`, `hasScenes`, `canRetry`). Atoms end in `Atom`. `handleX` implements,
  `onX` is the prop.
- No `utils.ts`, `common.ts` or `misc` dumping grounds; a helper is named for its one job.

### Python (API, worker, pipeline)

- Fully typed, `mypy --strict`; no `Any` in our own signatures (`ANN401`). Outside data (HTTP
  bodies, provider JSON, files on disk) is validated by a Pydantic model at the boundary.
- Types are `type` aliases, frozen dataclasses or frozen Pydantic models. No `Enum`: use
  `Literal[...]` unions. Branch on unions exhaustively with `match` and `assert_never`.
- Immutable data: `frozen=True`; never mutate an argument.
- Units in names: `duration_ms`, `sample_rate_hz`, `peak_memory_mb`.
- Guard clauses over nesting. More than ~4 parameters → a frozen dataclass of options (`PLR0913`).
- Names: `snake_case` values, functions and modules, `PascalCase` classes and errors,
  `SCREAMING_SNAKE_CASE` module constants. Booleans read as assertions. No `lambda` bound to a name.
- No `utils.py`, `helpers.py` or `common.py`; a module is named for its one job.
- Resources (models, child processes, temporary folders, connections) are acquired with a context
  manager, so they are released on success, failure and interruption.

## 3. Effects, errors and state

### Web

- Every side effect is an Effect: HTTP, server-sent events, storage, timers, clipboard, files.
  `Promise`, `async` and `try/catch` are not used in `app/ core/ features/ screens/` code; wrap a
  platform promise once in a `core` service with `Effect.tryPromise` and a typed error.
- `fetch` and `EventSource` are used only in `core/api`. Every response is decoded with the Schema
  paired with its generated binding (`bindingSchema<T>()`).
- Dependencies are `Context.Service` classes provided by `Layer`s. Each feature builds its runtime in
  `model/runtime.ts` on top of `CoreLive`.
- Errors are tagged values in the error channel: `ApiError` (decoded from the API, branch on
  `code`), `Data.TaggedError` for internal failures. Never throw, never match on message text,
  never store an error as a string. The user-facing copy is chosen from the tag or code in UI
  helpers.
- State is atoms: remote data `runtime.atom`, commands `runtime.fn` with `reactivityKeys`, shared
  local state `Atom.make`, derived state derived atoms. `useState` only for ephemeral state owned
  by one component.
- `Effect.run*` only in `app/` and tests. Components never run Effects or call services directly.
- Resources (event streams, listeners, timers) are acquired with `Effect.acquireRelease` or scoped
  layers so cleanup is guaranteed; no manual "is current" flags.

### Python

- Each module has one error base class in `errors.py`; its subclasses carry the data needed to
  recover and a closed `code`. `ApiError { code, message }` is the only error body that crosses
  HTTP, produced by one exception handler in `core`. Routes never raise `HTTPException`.
- Never catch `Exception` except at a process boundary (the worker loop, a route handler in `core`),
  and there through a named function that records the error. Never match on message text, never
  return an error as a string.
- Provider output is parsed into typed values; invalid output is a recoverable typed error, never a
  partially accepted step result.
- A heavy model is loaded inside a context manager that unloads it, also when the step fails.

### Landing

- No Effect. Scripts are strict TypeScript; `async`/`await` is allowed. A missing capability
  (WebGL, reduced motion, a refused autoplay) is a typed outcome that switches the page to its
  plain sections; it is never thrown past the boot in `app/`.

## 4. React, Astro and UI

- Function components declared with `function`, `type Props`. No classes.
- No `useEffect` for loading or synchronising data; only for DOM synchronisation (the address bar,
  keyboard shortcuts, focus, the canvas viewport). No `useMemo`/`useCallback` by reflex.
- Render `AsyncResult` with `AsyncResult.match` so loading, failure and success are all handled.
- One level of ternary in JSX; past that, return early or extract a component.
- **Our own UI kit lives in `shared/ui/`**, built on unstyled **Base UI** primitives
  (`@base-ui/react`) in the web app and on plain semantic elements in the landing page, styled with
  Tailwind. Need a basic component (button, input, switch, tabs, dialog, tooltip, toast, chip …)?
  **First look in `shared/ui/`. If it is not there, create it there** with `tv()` variants; never
  style a basic control inline inside a feature or section, never add another UI library.
- Styling is **Tailwind utility classes only**. No `.css` files except one global stylesheet per
  app, `app/styles.css` (Tailwind import, fonts, design tokens as `@theme` variables). No
  `<style>` blocks in `.astro` files. Colours, radii and shadows come from tokens (`bg-surface`,
  `text-muted`), never hex values or arbitrary `[...]` classes. A component with variants or long
  class lists defines them with `tv()` in its `styles.ts`.
- Controls are accessible and semantic.

## 5. Product invariants in code

- **$0 by default.** Every node has a local provider and it is the default. A cloud adapter is
  selected only by the user, with their key; CI and tests never call a cloud API.
- **One heavy model in memory at a time.** A step loads its model, processes every scene and
  unloads it ([pipeline](docs/architecture/pipeline.md)).
- **Resumable.** A step writes outputs atomically and records time and peak memory.
- **Honest status.** A provider is "Verified live" only after a real run; numbers in docs come from
  measurements.
- Apple-Silicon-only libraries are imported only in `modules/providers/infra/local` modules and in
  standalone uv scripts under `apps/api/scripts/`.

## 6. Tests

Patterns and examples: [`TESTING.md`](docs/engineering/TESTING.md).

| What | Where | Command |
| :--- | :--- | :--- |
| Pure TS helpers (+ properties) | `helpers/<name>/<name>.test.ts` | `bun test` |
| Web feature behaviour | `features/<x>/tests/*.test.ts`: atoms + test layers, no DOM | `bun test` |
| Python domain and services | `apps/api/tests/modules/<module>/`, fakes for ports | `pytest` |
| Steps and whole jobs | `apps/api/tests/modules/steps/`, `apps/api/tests/modules/workflows/`, fake providers | `pytest` |
| Web user flows | `apps/web/e2e/specs/*.e2e.ts` | `bun run test:e2e` |
| Landing | Lighthouse budget in CI | `bun run --cwd apps/landing lighthouse` |

- The name states the behaviour; Arrange · Act · Assert with one act; inputs from test data builders
  with valid defaults (`a_job(status="failed")`, `aJob({ status: 'failed' })`); tables of cases for
  rules (`test.each`, `pytest.mark.parametrize`); property tests for parsing and graph invariants.
- Fake only edges: `Api`, the clock, provider processes and models. No mocks of code we own.
- Assert typed errors by tag or code, never by message text.
- Every bug fix starts with a test that reproduces it. No snapshot tests of rendered output.
- Real models, memory and timing are checked by hand on the Mac; a green test does not validate them.

## 7. Tooling

- `bun run verify` runs everything CI runs. Lefthook runs Biome, typecheck, conventions, Knip,
  Ruff and mypy before each commit.
- Biome is the only formatter and linter for TS/JSON/CSS/Astro; Ruff formats and lints Python,
  mypy type-checks it. Do not disable a rule to make code pass; fix the code or, if the rule is
  wrong for a line, add a directive with the reason.
- `bun run check:conventions` checks what no linter covers: comments and docstrings, `flow.md` per
  web feature, stray stylesheets and `<style>` blocks.
- Knip (`bun run check:knip`) rejects unused files, exports and dependencies; delete the dead code or
  drop the `export`, and keep `knip.json` ignores to generated code only.
- Generated files (`apps/web/src/core/api/bindings`) are never edited by hand.
- Third-party GitHub Actions are pinned to a commit SHA with the version as the trailing
  `# vX.Y.Z` marker Dependabot reads; never a moving tag.
- No dependency for what the platform or an installed package already does. `effect` and
  `@effect/atom-react` are pinned exactly and upgraded together.
