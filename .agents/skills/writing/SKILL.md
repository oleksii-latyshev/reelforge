---
name: writing
description: Write or edit Reelforge prose — UI copy, error messages, docs, decisions, commit messages, roadmap entries. Use when adding user-facing strings or changing any Markdown file in the repository.
---

# Writing

## UI copy

- English, short, plain. One main action per screen.
- Progress says what is happening and roughly how long ("Drawing keyframes · scene 3 of 7").
- Errors: what happened + one way forward ("Ollama is not running. Start it and press Retry.").
  Never show stack traces; the full error goes to the step record.

## Docs

- Each fact lives in exactly one document; link instead of repeating. `docs/README.md` says which
  document owns which kind of fact; a new kind of fact gets a row there.
- Present tense, describe what is or what is planned; no narration — git keeps history.
- Numbers only from measurements on the target machine, with the machine named (M1 Pro, 16 GB).
- Tables for contracts and comparisons; code blocks only for things meant to be copied.
- A settled choice gets one row in `docs/decisions.md` (decision, why, rejected); changing it edits
  that row. A settled open question is removed from `docs/open-questions.md`.
- The repository is meant to be public: no personal data, keys or private hostnames.

## Commits

Conventional Commits with the area as scope (`feat(pipeline): …`, `fix(web): …`, `docs: …`). Body:
why, measured numbers for performance or quality changes, and what was checked by hand versus
automatically.
