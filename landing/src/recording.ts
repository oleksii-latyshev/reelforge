import recording from './recording.json';
import narration from './voice.json';

/** Recorded on a MacBook Pro, M1 Pro, 16 GB: scripts, step times and peak memory in GB. */
export const { reels, scenes, steps } = recording;
/** The narration of scene 1: loudness per slice (0 to 1) and the caption times in seconds. */
export const voice = narration;
/** How many words of it are said by this second. */
export const spokenAt = (second: number) =>
  second > 0 ? voice.words.filter((word) => second >= word.start).length : 0;
export const topic = 'Why octopuses have three hearts';

export type Step = (typeof steps)[number];

export const duration = (seconds: number) =>
  seconds < 60
    ? `${Math.round(seconds)} s`
    : `${Math.floor(seconds / 60)} min ${Math.round(seconds % 60)} s`;

const TONE: Record<string, string> = {
  script: '#5856D6',
  keyframes: '#E8730C',
  depth: '#E8730C',
  voice: '#D6336C',
  subtitles: '#D6336C',
  motion: '#0E8C8C',
  assemble: '#0E8C8C',
};
export const toneOf = (step: Step) => TONE[step.id] ?? '#5A5A60';
