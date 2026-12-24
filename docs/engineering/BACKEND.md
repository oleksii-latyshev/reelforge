# Python backend architecture

How `apps/api/reelforge/` is organised. Python owns jobs, workflows, the pipeline and the
providers ([architecture overview](../architecture/overview.md)); this document is about *how* that
code is shaped. The ideas are the same as on the web side, expressed in plain Python: vertical
slices, one-way dependencies, errors as data, dependencies passed in, resources that always close.
The normative short form is in [`CODE_REQUIREMENTS.md`](../../CODE_REQUIREMENTS.md).

## 1. Vertical slices, layered inside

Each module is a package under `modules/`. Inside it, code is split by **layer**, the same way a web
feature is split into `helpers / services / model / components`:

```text
apps/api/reelforge/
  app.py                 composition root: settings → adapters → services → routers; nothing else
  cli.py, worker.py,     other entry points: read the settings, parse arguments, build the same
  mcp_server.py          services, run; no module imports them
  core/                  cross-cutting infrastructure used by every module
    api_error.py         ApiError { code, message } and the one exception handler that writes it
    database.py          SQLite connection, migrations
    mac.py               memory and chip of this Mac, the peak-memory limit
    settings.py          one frozen `Settings`: paths, URLs, provider keys and notification
                         channels, read from the environment once by each entry point
    health.py            the `/api/health` router
    process.py           runs a child command, captures its output and records its peak memory
  shared/                product-agnostic helpers (the `JsonValue` type): no jobs, workflows or
                         providers in them
  modules/
    <module>/            jobs, workflows, saved_workflows, steps, providers, notifications, mcp
      __init__.py        public surface: imports only what other modules and app.py use
      domain.py          types and rules; pure: no I/O, no FastAPI, no sqlite3, no httpx
      ports.py           Protocols the service needs (repositories, providers, clocks)
      service.py         use cases: orchestrates domain rules through ports
      infra/             adapters implementing the ports (sqlite.py, ollama.py, fal.py …)
      routes.py          FastAPI router: thin, request → one service call → response
      contracts.py       Pydantic models that cross HTTP; the source of the TypeScript bindings
      errors.py          the module's error base class and its subclasses
```

Dependency direction inside a module: `routes → service → domain`, `service → ports`,
`infra → ports + domain`; every layer may raise the module's `errors`. `domain` depends on nothing
but the standard library, Pydantic and other modules' `domain`. Modules talk to each other through
the other module's `__init__.py`, never its internals. A module that grows past ~10 files splits
into sub-modules, not into `utils.py`. Across the package, imports go
`app → modules → core → shared`: `core` and `shared` never import a module, and nothing under
`modules/`, `core/` or `shared/` imports an entry point (`app`, `cli`, `worker`, `mcp_server`).
[import-linter](https://import-linter.readthedocs.io) contracts in the root `pyproject.toml`
enforce these rules (`lint-imports`, run by `bun run lint`).

Why: `app.py` held request models, SQL reads, file serving and every route in one module, and
`queue/store.py` was a bag of functions that the routes, the worker and the notifications all called
directly. Slicing by module and layering inside makes each rule testable without SQLite, FastAPI or
a model, and keeps routes from reaching into storage.

Modules:

| Module | Owns |
| --- | --- |
| `jobs` | creating, listing, retrying and reviewing jobs; job files; job events; the job queue the worker claims from; running one claimed job (`runner`, beside `service`); the workflow a job runs |
| `workflows` | the graph model, the node registry, its check, templates, sharing, the scheduler, cache and loops, running and regenerating a job, the default provider factories; layered `routes · contracts · service · infra · errors · domain`, with a pure domain (no provider, step or SDK import) |
| `saved_workflows` | the user's saved workflows |
| `steps` | each node's work (script, keyframes, voice, subtitles, depth, motion, assemble, agent) and the model manager; layered `service · infra · errors · domain`, and never imports the workflows module; a step with many inputs takes one request object |
| `providers` | the ports each step uses, the value types and errors that cross them, and the local and cloud adapters; layered `infra · ports · errors · domain`, imports nothing above it (no step, workflow or job code), and its adapters are reached only through the module's public API |
| `notifications` | the event a finished job sends and its webhook and macOS channels; layered `service · infra · ports · errors · domain`; a failing channel is logged and never fails the job |
| `mcp` | the MCP server for other agents: an HTTP client of the API, layered `tools · service · infra · ports · errors · domain`, importing no other module and no `core` |

## 2. Routes

```python
def saved_workflow_routes(service: SavedWorkflowService) -> APIRouter:
    router = APIRouter(prefix="/api/workflows")

    @router.get("/{saved_id}", responses=error_responses(SavedWorkflowNotFoundError))
    def get_saved(saved_id: str) -> SavedWorkflowBody:
        return SavedWorkflowBody.of_saved(service.get(saved_id))

    return router
```

- A route parses its arguments, calls **one** service method and turns the result into a
  `contracts.py` model. No SQL, no file paths, no provider calls, no business rules.
- A route declares its response model in its return type and its errors with
  `responses=error_responses(...)`, so the OpenAPI document, and the TypeScript bindings generated
  from it, are exact.
- The service is passed in when `app.py` builds the router; routes never construct dependencies and
  never read settings.
- Server-sent events are produced by the service as an iterator of `contracts.py` models; the route
  only wraps it in `EventSourceResponse`.

## 3. Errors

```python
class SavedWorkflowError(ReelforgeError):
    pass


class SavedWorkflowNotFoundError(SavedWorkflowError):
    code: ClassVar[ErrorCode] = "saved_workflow_not_found"
    status: ClassVar[HTTPStatus] = HTTPStatus.NOT_FOUND

    def __init__(self, saved_id: str) -> None:
        super().__init__("This saved workflow no longer exists. Open another one.")
        self.saved_id = saved_id
```

- Each module defines one error base class with subclasses in `errors.py`; class names end in
  `Error` (Ruff `N818`). A subclass carries the data needed to recover, a `code` from the closed
  `ErrorCode` literal union in `core/api_error.py`, the HTTP status, and a user-facing message that says what failed and how to recover.
- Exactly one error body crosses HTTP: `ApiError { code: ErrorCode, message: str }`, written by one
  exception handler registered in `app.py`. Internal details (paths, SQL, tracebacks) go to the log
  and the step record, never to the message.
- `ErrorCode` is exported to TypeScript with the bindings; the web app branches on it.
- Routes never raise `HTTPException`. Services raise their module's errors; a lower-level error
  (`sqlite3.Error`, `httpx.HTTPError`, a provider failure) is caught in `infra/` and re-raised as
  the port's error with `raise … from error`.
- Never `except Exception` outside a process boundary (the worker loop, the exception handler), and
  there through a named function (`record_step_failure`) that says what happens to the error.
- No comments and no docstrings; names, types and tests document the code
  (CODE_REQUIREMENTS › Principles).

## 4. HTTP types: generated bindings

Every model that crosses HTTP lives in a `contracts.py` and is reachable from a route signature, so
FastAPI puts it in the OpenAPI document.

- `bun run bindings` writes the OpenAPI document from `create_app()` and generates
  `apps/web/src/core/api/bindings/` from it. The generated files are committed with the Python
  change that caused them.
- CI regenerates the bindings and fails when the working tree changes, so a Python change without
  its TypeScript counterpart cannot merge.
- Field names stay `snake_case` on both sides; a Pydantic discriminated union
  (`Field(discriminator="kind")`) is how a union crosses HTTP.
- The web side pairs each binding with an Effect Schema ([`EFFECT.md`](EFFECT.md) §4).

## 5. Dependencies, concurrency and state

- A service receives its ports in its constructor; it never imports an adapter. `app.py`, `cli.py`
  and `worker.py` are the only modules that choose adapters, from settings.
- Ports are `typing.Protocol`s owned by the module that uses them, small and specific to that
  caller (`SavedWorkflowStore`, `LanguageModel`), not one interface per database table.
- The API and the worker are separate processes; SQLite is the only state they share. Each process
  opens its own connection in `core/database.py`.
- A heavy model is a context manager: `with manager.load(KeyframeModel) as model:` loads it,
  records time and peak memory, and unloads it on exit. Two loads never overlap.
- Time comes from the `Clock` port; tests use the fake clock instead of sleeping.

## 6. Lints and formatting

- Ruff formats and lints with the rule set in the root `pyproject.toml`; mypy runs `--strict`.
- `C901` (complexity 12), `PLR0913` (more than 4 arguments), `PLR0915` (more than 50 statements) and
  the 300-line module limit in `bun run check:conventions` keep units small.
- `bun run check:conventions` rejects comments and docstrings. The only inline text allowed is a
  tool directive: `# noqa: <code>`, `# type: ignore[<code>]`, `# pragma: no cover`.
- The one permanent exception: Apple-Silicon-only libraries (MLX, mflux, mlx-audio, mlx-whisper,
  torch, transformers) are imported inside the function that loads the model, only in
  `modules/providers/infra/local/`, each import line carrying `# noqa: PLC0415`. CI on Linux never
  imports them.
- `[tool.ruff.lint.per-file-ignores]` holds only `apps/api/tests/**` and `apps/api/scripts/**`
  (standalone uv scripts). Nothing under `reelforge/` is exempt; a new rule violation is fixed, not
  listed.
- Entry points write with `sys.stdout.write`, not `print` (`T201`).
- The environment is read in one place: `core/settings.py`. No other module touches `os.environ`;
  the entry points call `Settings.from_environment()` once and pass what they need down. Two
  pieces of state are process-wide, both set by the entry points from the settings: the provider
  keys that are present (`use_keys` in the workflows module), because Pydantic validates a workflow,
  including "this provider needs its key", where no argument can reach it; and the Mac in use
  (`use_mac` in `core/mac.py`), because the check, the engine and `metrics.json` read its limit.

## 7. Tests

| What | Where |
| :--- | :--- |
| Domain rules | `tests/modules/<module>/test_domain.py`, no I/O |
| Services | `tests/modules/<module>/test_service.py` with fakes of the ports |
| SQLite adapters | against a temporary database per test |
| Routes | `TestClient` over `create_app()` on a temporary job folder; asserts the status and the `ApiError` code |
| Pipeline | a full job with fake providers producing tiny placeholder files |
| Cloud adapters | recorded fixtures, no network ([providers](../architecture/providers.md#recorded-fixtures)) |

No mocks of code we own: fakes implement our ports and live in `tests/modules/<module>/fakes.py`, builders
in `tests/modules/<module>/builders.py`. `tests/` is a package, so tests import them as
`tests.modules.<module>.fakes`.
