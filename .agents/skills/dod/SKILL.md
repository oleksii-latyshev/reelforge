---
name: dod
description: Review a finished Reelforge change before it is committed or reported done — diff review, risk checklist, checks to run, manual checks to request. Use at the end of every implementation or after a subagent reports back.
---

# Definition of done

1. Read the diff (`git diff`, `git status` for new files) and compare it with the task. Reject
   drift.
2. Review only risks present in the diff:
   - invariants (`AGENTS.md`): no paid API calls or trial credits; never two heavy models loaded at
     once; a model is unloaded even when its step fails;
   - resume: step outputs written atomically (temporary name, then rename); a finished step is
     skipped on restart; regenerating a scene touches only that scene;
   - platform: MLX, mflux, mlx-audio and mlx-whisper imported only under `providers/local/`, so
     CI on Linux still imports everything else;
   - providers: a cloud adapter change updates its recorded fixtures; status labels stay honest
     ("Verified live" only if it ran);
   - docs: a changed step, artifact path, API endpoint, provider or decision is updated in
     `docs/` in the same change (`docs/README.md` says where);
   - privacy: no keys, `.env`, model weights or `jobs/` output in the diff;
   - tests: pure logic unit-tested; a bug fix starts with a failing test; the root cause is fixed
     everywhere it occurs.
3. Run `bun run verify`. While iterating, the narrower `bunx turbo run lint check-types test
   --filter=@reelforge/api` (or `@reelforge/web`).
4. Pipeline or model changes: one real run on the Mac with local models; note wall time and peak
   memory per step.
5. Report: what changed, checks run with results, and what still needs a real run on the Mac.
   Never call a roadmap stage done from code alone.
