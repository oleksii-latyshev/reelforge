# Landing page architecture

How `apps/landing/src/` is organised. What the page shows, where its data comes from and how it is
deployed is in [`repository.md`](repository.md#landing-page); the normative short form is in
[`CODE_REQUIREMENTS.md`](../../CODE_REQUIREMENTS.md). The landing page is a static Astro site with
one 3D scroll story; it has no server and no remote state, so it does not use Effect. It follows
the same layers, naming and style rules as the web app.

## 1. Layers

```text
apps/landing/src/
  pages/
    index.astro            the route: <Layout> + the sections in page order, nothing else
  app/
    layout.astro           <html>, <head>, the global stylesheet, the page script
    boot.ts                the page script: chooses story or plain sections, starts each section
    story-capability/      the typed choice between the two
    styles.css             Tailwind import, @theme tokens, the few rules that are not utilities
  sections/
    <name>/                one band of the page: top-bar, opening, story, gallery, services,
                           install, end
  core/
    recorded-run/          the recorded gallery runs: steps, times, memory, narration
    media/                 one sound at a time: voice, film and gallery players
    dom/                   typed element lookup, the one place that reads the document
  shared/
    ui/<name>/             our kit: pill, text button, terminal block, disclosure, still picture,
                           band
    helpers/<name>/        generic pure helpers (easing, formatting)
```

Imports only go **down** this list:

| Layer | May import | Never imports |
| :--- | :--- | :--- |
| `pages/` | `app`, `sections` | anything else |
| `app/` | `sections`, `core`, `shared` | `pages` |
| `sections/<x>/` | `core`, `shared`, files inside `x` | `pages`, `app`, **other sections** |
| `core/<x>/` | `shared`, other `core` modules through their public API | `pages`, `app`, `sections` |
| `shared/` | `shared` | everything above |

Biome enforces this table (`noRestrictedImports` overrides in `biome.json`).

## 2. Anatomy of a section

```text
sections/story/
  index.ts                 public API: the component and its start function
  story.astro              markup only: text, canvas, media
  styles.ts                the chapter recipe (tv)
  start-story.ts           the section's behaviour, called once by app/boot.ts
  playback/                the frame loop and the link to the worker
  page/  film/  ground/    what the page draws: text, the video, the ground colour
  sound/                   the voice and film buttons
  timeline/
    index.ts               the playhead: scroll position → chapter and progress
    timeline.test.ts
  scene/                   the three.js world, drawn in a worker on an OffscreenCanvas
    scene.worker.ts
    camera/index.ts (+ camera.test.ts)
    board/  cards/  materials/  memory/  narration/  poses/
    messages.ts            the typed protocol between the page and the worker
```

Rules:

- An `.astro` file holds markup and its frontmatter only; behaviour lives in a `.ts` file beside it.
  `app/layout.astro` has the two scripts of the page: the module script that loads `boot.ts`, and
  an inline one that takes `data-plain` off `<html>` before the first paint.
- A section's behaviour is a `start<Name>(root: HTMLElement, …)` function. `boot.ts` calls each one
  once and passes what sections share (the sound focus, the story's ground for the top bar); a
  section never queries the document outside its root. A section without behaviour has no such
  function.
- A section that shows another section's component takes it through a `<slot>` filled by the page
  (the opening picture inside the story).
- Numbers measured from a picture or a recording (positions on `editor.jpg`, step times) are named
  constants that say where they come from (`EDITOR_PICTURE_PIECES_PX`).
- Pure logic (timeline, camera paths, easing) is a function in its own folder with a `bun test`.
- No comments in any file, including HTML comments in `.astro` files
  (CODE_REQUIREMENTS › Principles).

## 3. Failure and fallback

The page has one fallback: the plain sections. `<html>` carries `data-plain` in the served HTML, so
without scripts and with reduced motion the page is already plain. `boot.ts` decides once from a
typed `StoryCapability` (`'live' | 'no-webgl' | 'reduced-motion'`). `'no-webgl'` means the browser
lacks WebGL 2 or an `OffscreenCanvas`; a machine that has both but cannot draw is found out by the
worker. That, a worker error, a lost WebGL context and a picture of the scene that does not load all
call the same `showPlainSections()`. Nothing is thrown past `boot.ts`. A refused autoplay is
expected and handled by the media module.

## 4. Styles

- **Tailwind utility classes only.** Tokens (colours, type scale, spacing, radii) are `@theme`
  variables in `app/styles.css`, the only stylesheet. No `<style>` blocks in `.astro` files, no hex
  values or arbitrary `[...]` classes in markup.
- Tailwind's preflight is not imported: the page keeps the browser's defaults, and a small `base`
  layer sets the rest.
- Values that change every frame are CSS custom properties that TypeScript sets on an element and
  its classes read (`--shown`, `--shift`, `--sky`). States are `data-*` attributes.
- What has no utility is a `@custom-variant`, `@theme` animation or `@utility` in `app/styles.css`.
  `plain:` styles the fallback.
- Basic controls come from `shared/ui/`. A control with variants defines them with `tv()` in a
  `styles.ts` beside it.

## 5. Budget

The page must keep all four Lighthouse scores at 100 on mobile (`apps/landing/lighthouserc.json`, run
in CI on every pull request that touches `apps/landing/`). Any change to the layers, the styles or the boot
order is checked against it before merging.
