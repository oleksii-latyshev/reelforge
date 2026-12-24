# Design

The web app follows Apple's interface conventions: a light grey ground, white cards, one blue for
action, the system font and generous space. Nothing is decorative; the reel is the only colourful
thing on screen. UI copy rules are in `.agents/skills/writing/SKILL.md`.

## Principles

- **One main action per screen**, drawn as the blue pill button. Everything else is grey.
- **Show the machine.** Memory in use, the loaded model and the current step are always visible
  while a job runs, because the product's promise is "runs on this Mac".
- **Honest numbers.** Time and memory figures appear only after they are measured; until then the
  UI shows a placeholder, never an estimate taken from a vendor.
- **Provider status is visible** wherever a model or service is picked:
  Local · Verified live · Ready to connect ([providers](../architecture/providers.md)).

## Screens

A sidebar (New video, Jobs, Storyboard, Library, Models) and a content column of at most 1120 px.
Below 780 px the sidebar stacks above the content. The workflow canvas is the exception to the
column: it takes up to 1520 px. Until the sidebar is built, a Video / Workflow switch beside the title
changes the view.

| Screen | Purpose | Main action |
| --- | --- | --- |
| New video | Topic, length (30/38/45 s), look, voice, motion; a plan card lists each step and its model. Built: one topic, or Several topics with one per line, and below the form Videos, the newest jobs with their status, which open on click until the Jobs and Library screens exist | Generate video |
| Workflow | The job's workflow on a canvas, or the default one before a job ([Workflow canvas](#workflow-canvas)) | Run, once it can be edited |
| Job progress | Seven-step progress bar, keyframes as they finish, memory and loaded model, short log. New video leads back to the form while the job goes on | — (Pause, Cancel) |
| Storyboard | 9:16 preview with subtitles; per scene: narration, prompt, Parallax / AI video, Redraw | Export MP4 |
| Library | Grid of reels with status (Finished, in progress, Stopped · Resume), search and filter | New video |
| Models | Grouped list per step with status badges, ElevenLabs key, memory limit | — |

## Tokens

### Colour

| Token | Value | Use |
| --- | --- | --- |
| `ground` | `#F5F5F7` | Page background |
| `surface` | `#FFFFFF` | Cards, grouped lists |
| `sidebar` | `#ECECEF` | Sidebar background |
| `fill` | `#E9E9EE` | Secondary buttons, segmented controls, search field |
| `label` | `#1D1D1F` | Primary text |
| `secondary` | `#636366` | Secondary text |
| `separator` | `#E5E5EA` | Dividers, empty progress tracks |
| `action` | `#0071E3` | Primary button, selection ring, running progress |
| `link` | `#0058B0` | Links and text buttons, selected sidebar item |
| `done` | `#34C759` | Finished steps |
| `warning` | `#FF9F0A` | Memory under load |
| `destructive` | `#C4271B` | Cancel, delete |

Status badges: Local `#1B7A35` on `#E6F6EA`; Verified live `#0058B0` on `#E8F2FE`; Ready to
connect `#55555A` on `#F2F2F5`.

### Type

Font stack: `-apple-system, BlinkMacSystemFont, "SF Pro Text", Inter, system-ui, sans-serif`;
monospace: `ui-monospace, "SF Mono", Menlo, monospace` for logs and file names.

| Style | Size / weight | Use |
| --- | --- | --- |
| Large title | 34 / 700, tracking −0.6 px | Screen title |
| Title | 20 / 600, tracking −0.3 px | Card title |
| Body | 17 / 400 | Topic field, intro text |
| Callout | 15 / 400–600 | List rows, button labels |
| Subhead | 13 / 600 | Field labels, group headers (upper case in Models) |
| Footnote | 13 / 400, `secondary` | Hints, descriptions |
| Caption | 12 / 400–600 | Badges, step names, legends |
| Canvas | 13 / 600 and 11 / 400 | A step's name; its model and status |

### Shape and space

| Token | Value |
| --- | --- |
| Spacing grid | 4 px; card padding 24–28 px; gap between cards 24 px; between sections 28 px |
| Radius | 4 (badges) · 6 (small controls, step icons) · 8 (selected segment) · 10 (segmented, fields) · 14 (list groups, tiles) · 20 (cards) · full (pill buttons) |
| Shadow | Cards `0 1px 2px rgba(0,0,0,0.04)`; selected segment `0 1px 3px rgba(0,0,0,0.12)` |
| Touch target | At least 44 px for primary buttons; 36 px for secondary buttons |

## Components

| Component | Shape |
| --- | --- |
| Primary button | `action` pill, white 15–17 px semibold text, 44–48 px high |
| Secondary button | `fill` pill, `link` text; `destructive` text for Cancel |
| Segmented control | `fill` track, 3 px inset; the selected segment is white with the small shadow |
| Option tile | White, 2 px border: `separator`, `action` when selected |
| Grouped list | White group with 14 px radius, rows at least 56 px, check mark in `action` for the choice |
| Step progress | Seven equal bars, 6 px high: `done`, `action` (partly filled), `separator` |
| Keyframe tile | 9:16, 10 px radius; dashed `action` border while drawing |

## Workflow canvas

The editor of [stage 11](roadmap.md#stage-11--workflow-editor-done), approved as the clickable
[demo](https://oleksii-latyshev.github.io/reelforge/demo/index.html#workflow). The demo also shows
steps no engine runs yet; the app draws only what `GET /api/nodes` and the workflow contain. The
numbers below are the pull requests of the [roadmap's list](roadmap.md#stage-11--workflow-editor-done).

### Layout

- Steps run **left to right** with an arrow on every connection, on a dotted `ground` canvas. The
  positions come from the workflow. Columns are 240 px apart and a step is 176 px wide, so 64 px
  stay free for the arrow.
- An arrow has the ink colour of the step it comes from: story, pictures, sound or video. It is
  `action` while it or one of its steps is selected. Its label says what the step gives: Script,
  Pictures, Depth map, Speech, Timed text or Clips; above a level arrow, on any other.
- A connection that a longer path already implies is hidden: the script goes to six steps, and
  drawing all of it hides the order. Selecting a step draws every connection it has, in `action`.
- The whole graph fits the canvas when it or another workflow opens, enlarged up to 150 % when there
  is room. Below 70 % its text is too small to read, so on a phone the canvas opens at the first
  step and is panned.
- Drag or scroll pans, pinch zooms. The bar at the bottom left has zoom out, the scale, zoom in,
  Fit and Full screen. The bar at the top left has Add, Undo, Redo and Tidy up; it is gone while
  the job runs.
- Full screen shows the canvas alone, with its bars and panels, and fits the graph to the new size.
  Exit full screen or Escape closes it. The button is hidden where the browser has no full screen.

### Step

| Part | Look |
| --- | --- |
| Card | `surface`, 14 px radius, hairline border and a small shadow; 2 px `action` ring when selected or running, `destructive` when failed |
| Name | 24 px icon tile and the node type's title from the API, numbered from the second of its type ("Voice 2") |
| Missing input | "Needs Voice" in `destructive` in place of the model, and a 1 px `destructive` border |
| Ports | One dot at each side while steps can be connected; an arrow joins the output to the input of the same type |
| Model | The provider's title, or the topic on the Topic step; "Cloud ·" in `link` before a cloud provider |
| Status | Only in a job. Waiting, Running ("Scene 3 of 7" on a per-scene step), Skipped or Failed; once done, the measured time and peak memory ("9 min 25 s · 10.6 GB"); a critic shows its score and time instead ("7 of 10 · 34 s"), a frame critic how many frames pass ("5 of 6 pass · 2 min 10 s"). In a loop, both steps show "Round 2 of 3" while it runs. A review waiting for the user shows "Needs your review" |

The icon's colour says what kind of work a step does. It never carries status.

| Kind | Steps | Ink on tint |
| --- | --- | --- |
| Start | Topic, any unknown type | `#3A3A3C` on `#F0F0F3` |
| Story | Script, Critic | `#4B49C8` on `#EEEEFC` |
| Pictures | Keyframes, Frame critic, Depth | `#C25E00` on `#FFF0E0` |
| Sound | Voice, Subtitles | `#C0306A` on `#FCE9F0` |
| Video | Motion, Assemble | `#0E7C86` on `#E2F3F5` |

Every step is reachable with Tab and read out with its model and status. Enter opens its
panel and moves the focus there, Escape closes it and gives the focus back. The running dot pulses
unless the system asks for reduced motion.

### Editing

| Part | Behaviour | Pull request |
| --- | --- | --- |
| Step panel | 320 px at the right, over the canvas on a phone: what the step does, its models under This Mac and Cloud with their [status badge](../architecture/providers.md#provider-status), the measured time and peak memory, the error. A cloud model without its key cannot be chosen and says which key it needs. The Topic step has the topic. Locked while the job runs | 2 |
| Run | The one blue button; starts a new job with the workflow as it is on the canvas. Without a topic it opens the Topic step. A changed workflow shows no times of the old job, has Discard changes, which also brings back Retry or Approve script of a stopped job, and a line names the steps that run in the cloud | 2 |
| Run again from here | In the panel of a step of a finished or failed job, while the workflow is unchanged: redoes the step and everything after it ([what is redone](../architecture/pipeline.md#run-again-from-a-step)). A line under the button says that the video is replaced and, on a critic in a loop, that the whole loop is redone | Stage 13 |
| Add | A searchable list of the engine's steps, grouped by kind, and Note; Topic only when there is none. A new step gets its inputs from the steps that make them and feeds the inputs that wait for it. The + on an arrow, shown on hover and focus, offers only steps that join one of its ends; the new step takes the arrow's target over | 3 |
| Connect | Drag from port to port; only ports of the same type accept the arrow, and none that closes a loop (a critic's loop is made in its panel). An input takes one arrow, so a new one replaces the old. The panel's Gets list does the same without dragging | 3 |
| Move, delete | Drag a step in 20 px steps. Delete step is in the panel, × on an arrow deletes the connection. Moving a step keeps the job's times on the canvas; any other change hides them | 3 |
| Undo, Redo | Any change to the graph or to a model, not the topic. Discard changes can be undone too | 3 |
| Tidy up | Lays the graph out again in columns, with short arrows; the built-in workflow stays as it is | 3 |
| Cannot run | The line above the canvas names the first step that misses an input, and Run opens it. The Video form shows the same line | 3 |
| Checks before a run | Lines above the canvas, gone while the job runs: the peak memory against the limit and its step ("Peak memory 8.6 of 11 GB, at Keyframes."), in `destructive` above the limit; the steps not measured; the steps whose result nothing uses. None of them stops a run. Without a step that makes a video, the main line says that the workflow makes none. An unused step has a dashed border and "Nothing uses it" in place of the model | 4 |
| Your instructions | A text on the Script step, up to 1000 characters, added to Reelforge's own rules | 5 |
| Critic | Your instructions, added to Reelforge's own rules for the critic, and Pass score, 1 to 10 of 10. Once it ran, Answer in the panel: the score, whether it passes and the weakest scene, then the notes | Stage 12, 1 |
| Frame critic | A step with no settings of its own but the loop: Send weak frames back to Keyframes, and Most rounds. Once it ran, Answer in the panel: how many frames pass, then one line per scene that is still weak, with its faults, or was drawn again | Stage 12 |
| Review | A step with no settings. When the run reaches it, the job stops with "The script waits for your review" and Approve script and New video under it, in both views; the Video view lists the scenes to read. Approving goes on with the run | Stage 12, 3 |
| Loop | On the Critic: Send the notes back to Script, and Most rounds, 1 to 10 (3 when turned on). It is off while the critic reads no Script. The arrow back is dashed and runs under both steps, or straight up when the critic stands below its step, labelled "Up to 3 rounds"; it has no + or ×, the panel turns it off. Once it ran, the Answer says how it ended ("Passed in round 2 of 3." or "No round passed in 3 rounds. Kept round 2, the best score.") and the score of each round | Stage 12, 2 |
| Style | A text on the Keyframes step, up to 200 characters; empty means the script's own style. Ready styles are pills below the field that fill it in: From the script, Soft 3D, Watercolor, Comic, Flat. A ready style is added only after FLUX.1 schnell drew it on the Mac and it looked like its name; pixel art and paper cut-outs did not. Below them the full prompt of a picture, with what the script will write in italics. Typing is one step of Undo | 5 |
| Notes | Yellow, 200 × 120 px, as plain text that is cut at the edge; the panel has all of it and deletes the note. A new one stands under the graph. Moved, opened and deleted like a step. A note keeps the job's times on the canvas | 6 |
| Saved workflows | Beside the name: Built in, Saved or Not saved; Save while something is not saved; and Workflows, a dialog to save under a new name, open, rename, duplicate and delete. Delete asks in its row. The built-in workflows are always in the list and cannot be changed: Explainer reel, which a new video runs, and Explainer with critic, which opens on the canvas, not saved; a copy of one gets a number. A deleted workflow that is on the canvas stays there, not saved | 6 |
| Unsaved changes | Opening another workflow, importing and New video ask first: Save, Do not save or Cancel. The browser asks before the page is closed or reloaded | 6 |
| Share | In the same dialog: export a file, copy as JSON, import a file. A line says what is in the file: the steps, their models, your instructions, the style and the notes; the topic, keys and videos stay. An import opens on the canvas, not saved, and Undo takes it back. What is wrong with a file is said in one line | 6 |

From the keyboard: Tab reaches the steps and each arrow's +. On a step, Enter opens it, the arrow
keys move it (a row of moves is one Undo) and Delete deletes it; the same on a note. ⌘Z undoes and ⇧⌘Z redoes outside
a text field. After a step is deleted the canvas has the focus, with the same 3 px `action` ring as a
button. The × on an arrow is not a tab stop, because Gets in the panel disconnects an input.

On a canvas narrower than 640 px a finger pans, so steps and arrows cannot be dragged and the dots
and arrow buttons are hidden. Everything else works there: adding, connecting and deleting through
the panel, choosing a model, Undo, Tidy up and Run.
