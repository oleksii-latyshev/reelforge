# Where to find an answer

Find the question, open the named section, read only that range (`grep -n '^#' <file>` lists the
headings). Never read the docs end to end. Each fact lives in one place; when you add a fact, put
it where this table says and link to it from elsewhere. Paths are relative to `docs/`.

## Product

| Question | Where |
| --- | --- |
| What Reelforge is, for whom, by which principles; what is deliberately not built | `product/vision.md` |
| What comes in which stage, and when a stage is done | `product/roadmap.md` |
| How the web app looks: screens, colour, type, spacing, components | `product/design.md` |

## Architecture

| Question | Where |
| --- | --- |
| System shape, life of a job, job and step statuses, HTTP and SSE API | `architecture/overview.md` |
| Driving Reelforge from another agent: MCP tools, running the server, client config | `architecture/overview.md#mcp-server` |
| Job notifications: events, webhook payload and signature, macOS, n8n | `architecture/overview.md#notifications` |
| Pipeline steps, inputs and outputs, memory budget, model manager, artifact layout, resume | `architecture/pipeline.md` |
| Workflow format, port types, node registry, scheduler, cache | `architecture/pipeline.md#workflows` |
| Provider interfaces, local and cloud implementations, their status, recorded fixtures | `architecture/providers.md` |

## Engineering

| Question | Where |
| --- | --- |
| How code is written: principles, layers, style, errors, state, tooling (normative) | `../CODE_REQUIREMENTS.md` |
| Web app layers, feature anatomy, React and UI kit rules | `engineering/FRONTEND.md` |
| Effect in the web app: services, errors, schemas, atoms, streams, tests | `engineering/EFFECT.md` |
| Python contexts and layers, routes, errors, generated HTTP bindings | `engineering/BACKEND.md` |
| Landing page layers, fallback, styles, Lighthouse budget | `engineering/LANDING.md` |
| What to test where; test patterns; E2E page objects | `engineering/TESTING.md` |
| The public landing page and demo: what it shows, sources of its data, deployment | `engineering/repository.md#landing-page` |
| Repository layout, workspace tasks, local setup | `engineering/repository.md` |
| How long each local model takes and how much memory it needs; how to rerun the benchmark | `engineering/benchmarks.md` |
| Issue → PR workflow, labels, milestones, commits | `../CONTRIBUTING.md` |
| Rules for agents and what enforces them | `../AGENTS.md` |

## Decisions

| Question | Where |
| --- | --- |
| Why a technology or approach was chosen, and what was rejected | `decisions.md` |
| What is not decided yet — ask the owner instead of picking silently | `open-questions.md` |
| The licence of each model | `architecture/providers.md#model-licences` |
