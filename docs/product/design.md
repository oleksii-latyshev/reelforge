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
Below 780 px the sidebar stacks above the content.

| Screen | Purpose | Main action |
| --- | --- | --- |
| New video | Topic, length (30/38/45 s), look, voice, motion; a plan card lists each step and its model | Generate video |
| Job progress | Seven-step progress bar, keyframes as they finish, memory and loaded model, short log | — (Pause, Cancel) |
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
| `secondary` | `#6E6E73` | Secondary text: 4.6:1 on `ground`; too faint on `sidebar`, use `label` there |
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

### Shape and space

| Token | Value |
| --- | --- |
| Spacing grid | 4 px; card padding 24–28 px; gap between cards 24 px; between sections 28 px |
| Radius | 6 (small controls) · 10 (segmented, fields) · 14 (list groups, tiles) · 20 (cards) · full (pill buttons) |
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
