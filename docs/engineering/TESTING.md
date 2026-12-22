# Testing

What to test where, and the patterns that keep tests readable as the code grows. The short rules are
in [`CODE_REQUIREMENTS.md`](../../CODE_REQUIREMENTS.md) §6.

## 1. The pyramid here

| Level | Proves | Tool | Location |
| :--- | :--- | :--- | :--- |
| Unit (TS) | a pure helper | `bun test` | `helpers/<name>/<name>.test.ts` |
| Property (TS) | an invariant over all valid inputs | `bun test` + Effect `Arbitrary` | beside the unit test |
| Behaviour (web) | a feature works through its atoms and services | `bun test` + test layers | `features/<x>/tests/` |
| Domain and service (Python) | rules and use cases with fake ports | `pytest` | `apps/api/tests/modules/<module>/` |
| Route (Python) | request → service → response or `ApiError` | `pytest` + `TestClient` | `apps/api/tests/modules/<module>/` |
| Steps and whole jobs | one step, or a whole job, with fake providers | `pytest` | `apps/api/tests/modules/steps/`, `apps/api/tests/modules/workflows/` |
| Cloud adapter | a provider against recorded responses | `pytest` | `apps/api/tests/fixtures/<provider>/` |
| E2E (web) | a user flow in the real UI against a fake API | Playwright | `apps/web/e2e/` |
| Landing | performance, accessibility, best practices, SEO | Lighthouse | CI |
| Unit (landing) | a pure helper, the playhead, the camera, the capability | `bun test` | beside the file |
| Manual | real models, memory, timing, picture and sound quality | the Mac | the PR's Verification section |

Push each check to the lowest level that can prove it. E2E proves flows, not details.

## 2. Unit and behaviour tests

### Name the behaviour

The test name is a sentence about behaviour, readable without the body:

```ts
describe('connect', () => {
  test('refuses a connection that would close a loop', …);
  test('replaces the edge that already feeds the input', …);
});
```

```python
def test_retry_restarts_from_the_failed_step() -> None: …
```

Not `test('works')`, not `def test_retry_2()`.

### Arrange · Act · Assert

One behaviour per test, three visible blocks separated by a blank line. One act. Assert the
outcome, not the steps that led to it.

```ts
test('a removed step takes its edges with it', () => {
  const graph = aGraph({ steps: [aStep({ id: 'voice' })], edges: [anEdge({ to: 'voice' })] });

  const edited = removeStep(graph, 'voice');

  expect(edited.edges).toEqual([]);
});
```

### Test data builders

Build inputs with small builders that have valid defaults and take overrides, so each test shows
only what matters for it. TypeScript builders live in `features/<x>/tests/builders.ts` (or
`core/api/testing/` for API types shared by many features) and are typed against the generated
bindings. Python builders live in `apps/api/tests/modules/<module>/builders.py`:

```python
def a_job(**overrides: Unpack[JobFields]) -> Job:
    return Job(**{"id": "job-1", "topic": "Why octopuses have three hearts", "status": "queued", **overrides})
```

No shared mutable fixtures; no JSON blobs copied between tests.

### Table-driven cases

When the same rule is checked on several inputs, use a table of named rows instead of copies:
`test.each` in TypeScript, `pytest.mark.parametrize` with `ids` in Python.

### Properties for rules with many inputs

Graph edits, workflow checks and parsing have invariants that examples miss. Generate inputs from the
same Schema the code decodes with (`Arbitrary.schema` + `Arbitrary.checkEffect`), or with Hypothesis
strategies built from the Pydantic model on the Python side.

### Time and effects

- Time-dependent Effects run with `TestClock` (`effect/testing`); Python services take the `Clock`
  port and tests pass the fake. Never sleep in a test.
- Behaviour tests drive the real atoms in a fresh `AtomRegistry` with the feature runtime's layer
  replaced ([`EFFECT.md`](EFFECT.md) §7). Fake only the edges (`Api`, `EventSource`, clock), never a
  service of our own.
- Python services are tested with fakes of their ports from `tests/modules/<module>/fakes.py`; a fake
  honours the port's contract, errors included.
- Assert typed errors by tag or code, never by message text.

## 3. E2E: Page Object Model with fixtures

E2E tests follow Playwright's [Page Object Model](https://playwright.dev/docs/pom), with fixtures so
pages stay small and specs read like the product. They run in Chromium against the built app.

```text
apps/web/
  playwright.config.ts
  e2e/
    fixtures/
      index.ts            test = base.extend<{ api, app, videoPage, workflowPage }>
      api/                FakeApi (`api`): one controller per area (jobs, saved, workflows), server
    pages/
      app.ts              open, reload, tab switch, address
      video-page.ts       one class per screen: locators + screen-level actions
      workflow-page.ts
    components/
      canvas.ts           one class per reusable widget, composed into pages
      step-panel.ts
    data/
      builders.ts         test data builders typed against the generated bindings
    specs/
      new-video.e2e.ts    tests only: user intent + expectations
```

```ts
test('a failed step shows its message and Retry resumes the job', async ({ app, videoPage, api }) => {
  api.jobs.add(aJob());
  await app.open('/?job=job-1');
  api.jobs.fail('job-1', 'voice', 'Kokoro could not load. Press Retry.');

  await videoPage.actions.retry();

  await expect(videoPage.status).toHaveText('Waiting for the worker to start');
});
```

### The fake API

Each test gets its own small HTTP server on a free port. It serves `apps/web/dist` and answers
`/api/*` from an in-process `FakeApi`, so requests and server-sent events are real and same-origin.
Playwright's `route.fulfill` cannot stream events, and a timer-driven mock makes flaky tests.

- The test drives the job: `api.jobs.step(...)`, `scene(...)`, `finish(...)`, `fail(...)`,
  `loseStream(...)`. Nothing moves on a timer. A client that connects late receives the current
  state first, as with the real API.
- A request the fake does not handle fails the test, and so does a page error or a console error.
- The browser logs every failed request as a console error. A test that expects one says so with
  `api.expectFailedRequest(path)`; `api.refuseOnce(path, status, code, message)` does it for you.
- The node types and templates come from `apps/web/dev/mock-workflow.json`.

### Running and debugging

| Command | Does |
| --- | --- |
| `bun run test:e2e` | Builds the web app, then runs every spec |
| `bun run test:e2e -- --repeat-each=5` | Runs each spec five times, to find a flaky one |
| `bun run --cwd apps/web test:e2e -- specs/sharing` | Runs one file against the last build |
| `bunx playwright install chromium` (in `apps/web`) | Downloads the browser once |
| `bunx playwright show-trace test-results/<test>/trace.zip` (in `apps/web`) | Replays a failed test step by step |

CI keeps `playwright-report/` and `test-results/` of a failed run as the `playwright-report`
artifact.

### Rules

- **Specs hold intent and assertions**; page objects hold locators and multi-step actions. A spec
  never contains a selector.
- **Fixtures, not constructors.** Specs receive page objects and the fake API through `test.extend`
  fixtures; a spec never writes `new VideoPage(page)` or installs fakes by hand. The fixtures are
  `videoPage` and `workflowPage` because Playwright already has a `video` option.
- **Keep page classes small.** A page owns only its own screen; anything reusable is a component
  object composed into pages. When a page class passes ~150 lines or mixes two areas, split it.
- Locate by role, label and visible English text; never by CSS class. A connector handle of a canvas
  step has no accessible name, so `components/canvas.ts` finds it by React Flow's `data-handlepos`.
- Page objects return locators or perform actions; they do not assert, except waiting helpers
  whose name says so (`waitUntilDone`).
- No `waitForTimeout`; wait for a visible state.
- No retries, locally or in CI: a flaky test is a bug.
- Each spec is independent: fresh page, fresh fake API.

## 4. Python

- Domain tests are plain functions with no I/O.
- Services are tested with fake ports; SQLite adapters against a temporary database per test.
- Routes are tested through `TestClient(create_app(...))` with fake services and assert the status
  and the `ApiError` code.
- Pipeline steps run with fake providers that write tiny placeholder files; real models are run by
  hand on the Mac and the result is written in the PR.
- Every bug fix starts with a failing test that reproduces it.
