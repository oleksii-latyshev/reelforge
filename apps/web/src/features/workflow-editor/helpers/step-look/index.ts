type Tone = 'start' | 'story' | 'picture' | 'sound' | 'video';

type Look = { readonly tone: Tone; readonly icon: string };

const LOOKS: Readonly<Record<string, Look | undefined>> = {
  topic: { tone: 'start', icon: 'M2.5 3.5h11v7.5h-6l-3 2.5V11h-2z' },
  script: { tone: 'story', icon: 'M10.5 2.5l3 3-7.5 7.5H3v-3z' },
  agent: {
    tone: 'story',
    icon: 'M8 2l1.8 3.7 4 .6-2.9 2.8.7 4L8 11.2 4.4 13.1l.7-4L2.2 6.3l4-.6z',
  },
  review: { tone: 'story', icon: 'M2.5 8.5l3.5 3.5 7.5-8' },
  keyframes: { tone: 'picture', icon: 'M2.5 3.5h11v9h-11zM2.5 10.5l3-3 2.5 2.5 2-2 3.5 3.5' },
  'frame-critic': {
    tone: 'picture',
    icon: 'M1.5 8S4 3.5 8 3.5 14.5 8 14.5 8 12 12.5 8 12.5 1.5 8 1.5 8zM8 6a2 2 0 100 4 2 2 0 000-4z',
  },
  depth: {
    tone: 'picture',
    icon: 'M8 2.5l5.5 2.8L8 8 2.5 5.3zM2.5 8.2L8 11l5.5-2.8M2.5 11L8 13.8l5.5-2.8',
  },
  voice: { tone: 'sound', icon: 'M2.5 7v2M5 5.5v5M7.5 3.5v9M10 5.5v5M12.5 7v2' },
  subtitles: { tone: 'sound', icon: 'M2.5 4h11v8h-11zM5 7.5h6M5 9.5h4' },
  motion: { tone: 'video', icon: 'M2.5 4.5h8v7h-8zM10.5 7l3-1.8v5.6l-3-1.8' },
  assemble: { tone: 'video', icon: 'M2.5 3h11v10h-11zM5 3v10M11 3v10M2.5 8H5M11 8h2.5' },
};

const PLAIN_LOOK: Look = { tone: 'start', icon: 'M3.5 3.5h9v9h-9z' };

const KINDS = [
  ['start', 'Start'],
  ['story', 'Story'],
  ['picture', 'Pictures'],
  ['sound', 'Sound'],
  ['video', 'Video'],
] as const;

export function lookOf(type: string): Look {
  return LOOKS[type] ?? PLAIN_LOOK;
}

export function byKind<Entry extends { readonly type: string }>(
  types: readonly Entry[],
): { kind: string; types: Entry[] }[] {
  return KINDS.map(([tone, kind]) => ({
    kind,
    types: types.filter(({ type }) => lookOf(type).tone === tone),
  })).filter((group) => group.types.length > 0);
}
