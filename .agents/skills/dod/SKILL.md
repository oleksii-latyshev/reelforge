---
name: dod
description: Review a finished Reelforge change before it is committed or reported done — diff review, risk checklist, checks to run, manual checks to request. Use at the end of every implementation or after a subagent reports back.
---

# Definition of done

1. Read the diff (`git diff`, `git status` for new files) and compare it with the task. Reject
   drift.
2. Review only risks present in the diff:
   - principles: no comments or docstrings (`bun run check:conventions`), names say intent, one job
     per unit, no speculative abstraction, every fact in one place, English only;
   - layers: imports go down, no feature→feature or section→section, public `index.ts` /
     `__init__.py` only; Python routes thin, `domain` pure, services depend on ports;
   - web: side effects are Effects, state is atoms, `AsyncResult.match`, no `useEffect` data
     loading, no `Effect.run*` outside `app/` and tests; feature `flow.md` matches the changed flow;
   - UI: controls from `shared/ui` (Base UI + Tailwind), no new `.css` or `<style>`, no hex or
     `[...]` values;
   - HTTP contract: a changed `contracts.py` model → bindings regenerated and schema updated in the
     same change;
   - errors: typed end to end, `ApiError` the only body over HTTP, no `HTTPException` in routes, no
     `throw`, no message matching, no swallowed exception;
   - invariants (`AGENTS.md`): no paid API calls or trial credits; never two heavy models loaded at
     once; a model is unloaded even when its step fails;
   - resume: step outputs written atomically (temporary name, then rename); a finished step is
     skipped on restart; regenerating a scene touches only that scene;
   - platform: MLX, mflux, mlx-audio and mlx-whisper imported only under `modules/providers/infra/local/`, so CI
     on Linux still imports everything else;
   - providers: a cloud adapter change updates its recorded fixtures; status labels stay honest
     ("Verified live" only if it ran);
   - docs: a changed step, artifact path, API endpoint, provider or decision is updated in `docs/`
     in the same change (`docs/README.md` says where);
   - landing: the Lighthouse budget still holds;
   - privacy: no keys, `.env`, model weights or `jobs/` output in the diff;
   - tests: pure logic unit-tested, web feature behaviour test, Python service with fake ports; a bug
     fix starts with a failing test; the root cause is fixed everywhere it occurs;
   - blast radius: if the diff changes an HTTP contract, a stored format or a widely used helper, run
     the `blast-radius` skill and include its "safe because" line in the report.

   Skip rules a tool already enforces (`AGENTS.md` › Rules and what enforces them).
3. Run `bun run verify`. While iterating, the narrower `bunx turbo run lint check-types test
   --filter=@reelforge/api` (or `@reelforge/web`).
4. Pipeline or model changes: one real run on the Mac with local models; note wall time and peak
   memory per step.
5. Report: what changed, checks run with results, and what still needs a real run on the Mac.
   Never call a roadmap stage done from code alone.
