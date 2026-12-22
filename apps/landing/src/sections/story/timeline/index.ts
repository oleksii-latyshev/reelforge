import { span, step } from '@/shared/helpers/easing';

export const CHAPTERS_VH = [90, 170, 190, 250, 140, 190, 190, 280, 170];
export const TOTAL_VH = CHAPTERS_VH.reduce((sum, length) => sum + length, 0);
const LAST = CHAPTERS_VH.length - 1;

function startOf(chapter: number) {
  return CHAPTERS_VH.slice(0, chapter).reduce((sum, length) => sum + length, 0);
}

export function playheadAt(progress: number): number {
  const at = span(progress, 0, 1) * TOTAL_VH;
  let chapter = LAST;
  while (chapter > 0 && at < startOf(chapter)) chapter--;
  return chapter + (at - startOf(chapter)) / (CHAPTERS_VH[chapter] ?? 1);
}

export function progressAt(chapter: number, part: number) {
  return (startOf(chapter) + part * (CHAPTERS_VH[chapter] ?? 0)) / TOTAL_VH;
}

export function memoryAt(t: number, count: number) {
  const at = span(t, 7.12, 7.9) * count;
  const current = Math.min(count - 1, Math.floor(at));
  const leaves = current < count - 1;
  const loaded = step(at - current, 0, 0.3) * (leaves ? 1 - step(at - current, 0.8, 1) : 1);
  return { current, loaded, started: at > 0 };
}
