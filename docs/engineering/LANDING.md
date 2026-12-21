# Landing page architecture

How `landing/src/` is organised. What the page shows, where its data comes from and how it is
deployed is in [`repository.md`](repository.md#landing-page); the normative short form is in
[`CODE_REQUIREMENTS.md`](../../CODE_REQUIREMENTS.md). The landing page is a static Astro site with
one 3D scroll story; it has no server and no remote state, so it does not use Effect. It follows
the same layers, naming and style rules as the web app.

## 1. Layers

```text
landing/src/
  pages/
    index.astro            the route: <Layout> + the sections in page order, nothing else
  app/
    layout.astro           <html>, <head>, fonts, the global stylesheet, the page script
    boot.ts                the page script: chooses story or plain sections, starts each section
    styles.css             Tailwind import, @theme tokens, the plain-sections fallback
  sections/
    <name>/                one band of the page: opening, story, gallery, services, install, end
  core/
    recorded-run/          the recorded gallery runs: steps, times, memory, narration
    media/                 one sound at a time: voice, film and gallery players
    dom/                   typed element lookup, the one place that reads the document
  shared/
    ui/<name>.astro        our kit: pill button, terminal block, disclosure, still picture
    helpers/<name>/        generic pure helpers (easing, interpolation, formatting)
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
  start-story.ts           the section's behaviour, called once by app/boot.ts
  scene/                   the three.js world, drawn in a worker on an OffscreenCanvas
    scene.worker.ts
    camera/index.ts (+ camera.test.ts)
    board/index.ts
    messages.ts            the typed protocol between the page and the worker
  timeline/
    index.ts               the playhead: scroll position → chapter and progress
    timeline.test.ts
```

Rules:

- An `.astro` file holds markup and its frontmatter only; behaviour lives in a `.ts` file beside it.
  No inline `<script>` except the one module script in `app/layout.astro` that loads `boot.ts`.
- A section's behaviour is a `start<Name>(root: HTMLElement)` function. `boot.ts` calls each one
  once; a section never queries the document outside its root.
- Numbers measured from a picture or a recording (positions on `editor.jpg`, step times) are named
  constants that say where they come from (`EDITOR_PICTURE_PIECES_PX`).
- Pure logic (timeline, camera paths, easing) is a function in its own folder with a unit test.
- No comments in any file, including HTML comments in `.astro` files
  (CODE_REQUIREMENTS › Principles).

## 3. Failure and fallback

The page has one fallback: the plain sections, shown without WebGL, with reduced motion, without
scripts, or when the 3D scene fails to start. `boot.ts` decides it once from a typed
`StoryCapability` (`'live' | 'no-webgl' | 'reduced-motion'`) and every later failure (a worker
error, a texture that does not load) calls the same `showPlainSections()`. Nothing is thrown past
`boot.ts`. A refused autoplay is expected and handled by the media module, not logged as an error.

## 4. Styles

- **Tailwind utility classes only.** Tokens (colours, type scale, radii, the story's ground colours)
  are `@theme` variables in `app/styles.css`, the only stylesheet. No `<style>` blocks in `.astro`
  files, no hex values or arbitrary `[...]` classes in markup.
- Values that change every frame (the camera, the ground colour, a card's position) are set from
  TypeScript as CSS custom properties on the section root, and the classes read them.
- Basic controls come from `shared/ui/`. A control with variants defines them with `tv()` in a
  `styles.ts` beside it.

## 5. Budget

The page must keep all four Lighthouse scores at 100 on mobile (`landing/lighthouserc.json`, run in
CI on every pull request that touches `landing/`). Any change to the layers, the styles or the boot
order is checked against it before merging.
