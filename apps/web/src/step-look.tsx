// How a step type looks: its icon and the kind of work it does (docs/product/design.md › Step).

import './step-look.css';
import type { NodeType } from './api.js';

// Presentation only: a step type without an entry gets the neutral colour and a plain square.
const LOOKS: Record<string, { tone: string; icon: string }> = {
  topic: { tone: 'start', icon: 'M2.5 3.5h11v7.5h-6l-3 2.5V11h-2z' },
  script: { tone: 'story', icon: 'M10.5 2.5l3 3-7.5 7.5H3v-3z' },
  agent: {
    tone: 'story',
    icon: 'M8 2l1.8 3.7 4 .6-2.9 2.8.7 4L8 11.2 4.4 13.1l.7-4L2.2 6.3l4-.6z',
  },
  review: { tone: 'story', icon: 'M2.5 8.5l3.5 3.5 7.5-8' },
  keyframes: { tone: 'picture', icon: 'M2.5 3.5h11v9h-11zM2.5 10.5l3-3 2.5 2.5 2-2 3.5 3.5' },
  depth: {
    tone: 'picture',
    icon: 'M8 2.5l5.5 2.8L8 8 2.5 5.3zM2.5 8.2L8 11l5.5-2.8M2.5 11L8 13.8l5.5-2.8',
  },
  voice: { tone: 'sound', icon: 'M2.5 7v2M5 5.5v5M7.5 3.5v9M10 5.5v5M12.5 7v2' },
  subtitles: { tone: 'sound', icon: 'M2.5 4h11v8h-11zM5 7.5h6M5 9.5h4' },
  motion: { tone: 'video', icon: 'M2.5 4.5h8v7h-8zM10.5 7l3-1.8v5.6l-3-1.8' },
  assemble: { tone: 'video', icon: 'M2.5 3h11v10h-11zM5 3v10M11 3v10M2.5 8H5M11 8h2.5' },
};
const PLAIN = { tone: 'start', icon: 'M3.5 3.5h9v9h-9z' };

const KINDS = [
  ['start', 'Start'],
  ['story', 'Story'],
  ['picture', 'Pictures'],
  ['sound', 'Sound'],
  ['video', 'Video'],
] as const;

function lookOf(type: string): { tone: string; icon: string } {
  return LOOKS[type] ?? PLAIN;
}

export function toneOf(type: string): string {
  return lookOf(type).tone;
}

/** The types under the name of their kind, kinds without types left out. */
export function byKind(types: NodeType[]): { kind: string; types: NodeType[] }[] {
  return KINDS.map(([tone, kind]) => ({
    kind,
    types: types.filter(({ type }) => toneOf(type) === tone),
  })).filter((group) => group.types.length > 0);
}

/** Takes its colours from the closest `data-tone`. */
export function StepIcon({ type }: { type: string }) {
  return (
    <span className="canvas-step-icon">
      <svg viewBox="0 0 16 16" aria-hidden="true">
        <path d={lookOf(type).icon} />
      </svg>
    </span>
  );
}
