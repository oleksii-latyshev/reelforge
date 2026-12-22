---
name: ui-component
description: Find or create a basic UI control (button, input, switch, tabs, dialog, tooltip, toast, chip, kbd…) for the Reelforge web app or landing page. Use whenever a component needs a control that is not built yet, before writing any styled element in a feature, screen or section.
---

# UI kit component

1. **Look first:** `ls apps/web/src/shared/ui/` (web) or `ls apps/landing/src/shared/ui/` (landing). If
   the control exists, use it through its public props; extend it with a new variant there if the
   design needs one. Never restyle it from a feature or section.
2. **Create when missing:** `shared/ui/<kebab-name>/`
   - Web: `index.tsx` wraps the matching Base UI primitive (`@base-ui/react`; check its exports in
     `node_modules/@base-ui/react/` before guessing an API) or a semantic element when Base UI has
     none. Function component, `type Props`, named export, forwards `className` for layout only.
   - Landing: `<name>.astro` on a semantic element, props typed in the frontmatter.
   - `styles.ts` holds the `tv()` recipe (`import { tv } from '@/shared/ui/tv'`): base classes plus
     variants (`tone`, `size`, …) on theme tokens (`bg-surface`, `text-muted`, `rounded-control`);
     every state the design shows: hover, `focus-visible`, `disabled`, pressed or checked (Base UI
     exposes `data-*` attributes for them).
3. Generic only: no product words, no API calls, no atoms. Accessible name, keyboard and focus
   behaviour come from Base UI or the semantic element; keep them.
4. Match `docs/product/design.md`. No `.css`, no hex, no `[...]` values, no comments. Check with
   `bun run check && bun run check:conventions`.
