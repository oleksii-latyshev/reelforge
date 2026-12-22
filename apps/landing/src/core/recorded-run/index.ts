import recording from './recording.json';
import narration from './voice.json';

export const { reels, scenes, steps } = recording;

export const voice = narration;

export function spokenAt(second: number) {
  return second > 0 ? voice.words.filter((word) => second >= word.start).length : 0;
}

export const topic = 'Why octopuses have three hearts';

export type Step = (typeof steps)[number];

const TONE: Record<string, string> = {
  script: '#5856D6',
  keyframes: '#E8730C',
  depth: '#E8730C',
  voice: '#D6336C',
  subtitles: '#D6336C',
  motion: '#0E8C8C',
  assemble: '#0E8C8C',
};

export function toneOf(step: Step) {
  return TONE[step.id] ?? '#5A5A60';
}
