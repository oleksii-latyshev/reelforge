---
name: feature
description: Create a new slice in Reelforge — a web feature in apps/web/src/features (or core/, shared/, screens/), a Python module in apps/api/reelforge/modules, or a landing section. Use before adding such a folder or a new HTTP endpoint with its UI.
---

# Feature slice

Reference implementation: `apps/web/src/features/saved-workflows` with `apps/web/src/core/api` and
`apps/api/reelforge/modules/saved_workflows`. Open them first and mirror their shape; read
`docs/engineering/FRONTEND.md` §2, `BACKEND.md` §1 or `LANDING.md` §2 only if something is unclear.

## Decide the home

- User-facing web capability → `apps/web/src/features/<kebab-name>/`. Used by two features →
  `core/` (product) or `shared/` (generic). Page layout and wiring → `screens/<screen>/`.
- Features never import each other. If you need another feature, the screen composes both.
- Python: a new module → `apps/api/reelforge/modules/<snake_name>/`; a new use case of an
  existing module → that module's `service.py`.
- Landing: one band of the page → `apps/landing/src/sections/<kebab-name>/`.

## Build in this order

1. **Python first** (if data crosses HTTP): domain types and rules in `domain.py`; ports as
   `Protocol`s in `ports.py`; the use case in `service.py`; adapters in `infra/`; errors in
   `errors.py` with a new `ErrorCode`; request and response models in `contracts.py`; a thin route
   in `routes.py`, mounted in `app.py`. Run `bun run bindings` to regenerate
   `apps/web/src/core/api/bindings/`.
2. **Schema**: `apps/web/src/core/api/schemas/<name>.ts` with `bindingSchema<Generated>()(...)`;
   export it from `core/api/index.ts`.
3. **Service** `services/<name>-service.ts`: `Context.Service` class + static `layer`, methods return
   `Effect`s with typed errors, via `requestJson`.
4. **Model** `model/runtime.ts` (`Atom.runtime(Service.layer.pipe(Layer.provide(CoreLive)))`) and
   `model/atoms.ts` (remote `runtime.atom`, commands `runtime.fn` + `reactivityKeys` + lifetime).
5. **Helpers** `helpers/<name>/index.ts` + `<name>.test.ts` for pure logic.
6. **Components** `components/<name>/index.tsx`: compose controls from `shared/ui` (missing one →
   `ui-component` skill), Tailwind only for layout, no `.css`; render `AsyncResult.match`.
7. **Tests**: Python service tests with fakes of the ports, a route test asserting the `ApiError`
   code; a web behaviour test `tests/<feature>.test.ts` with real atoms and a fake `Api` layer.
8. **Public API** `index.ts` / `__init__.py`: explicit names only.
9. **Flow** `flow.md`: Mermaid `sequenceDiagram` per user action, success and typed failures
   (FRONTEND.md §2). Write it before the code when the flow is new; it is the plan.

No comments or docstrings anywhere: when a line needs explaining, extract a named function or
constant.

## Check

`bun run check && bun run check:conventions && bun run check-types && bun run lint`; tests run in
pre-commit and CI.
