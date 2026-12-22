import { find, findAll, setStyles, setText } from '@/core/dom';
import { spokenAt, steps, topic } from '@/core/recorded-run';
import { span, step } from '@/shared/helpers/easing';
import { duration } from '@/shared/helpers/format';
import { groundAt, isNight } from '../ground';
import type { State } from '../scene/messages';
import { memoryAt } from '../timeline';

export function makePage(root: HTMLElement, copies: HTMLElement[]) {
  const stage = find(root, '#stage');
  const typed = find(root, '#typed');
  const opening = find(root, '[data-opening]');
  const words = findAll(root, '#words span');
  const amount = find(root, '#gb');
  const name = find(root, '#who');
  const last = copies.length - 1;

  function drawCopy(copy: HTMLElement, chapter: number, t: number) {
    const first = chapter === 0;
    const come = first ? 1 : step(t, chapter + 0.03, chapter + 0.13);
    const go = first ? step(t, 0.5, 0.85) : step(t, chapter + 0.86, chapter + 0.96);
    const shown = come * (chapter === last ? 1 : 1 - go);
    const below = t - chapter < 0.5 && !first;
    copy.toggleAttribute('data-away', shown <= 0.01);
    setStyles(copy, {
      '--shown': String(shown),
      '--shift': `translateY(${(1 - shown) * (below ? 24 : -24)}px)`,
    });
  }

  function drawMemory(t: number) {
    const { current, loaded } = memoryAt(t, steps.length);
    const entry = steps[current];
    if (!entry) return;
    setText(amount, `${(entry.peak * loaded).toFixed(1)} GB`);
    setText(name, `${entry.name}, ${entry.model}: ${duration(entry.seconds)}`);
  }

  return ({ t, second }: State) => {
    setStyles(stage, { '--sky': groundAt(t) });
    stage.toggleAttribute('data-night', isNight(t));
    setStyles(opening, { '--shown': String(1 - step(t, 0.45, 0.8)) });
    copies.forEach((copy, chapter) => {
      drawCopy(copy, chapter, t);
    });
    setText(typed, topic.slice(0, Math.round(topic.length * span(t, 1.08, 1.36))));
    const spoken = spokenAt(second);
    words.forEach((word, i) => {
      word.toggleAttribute('data-said', i < spoken);
    });
    drawMemory(t);
  };
}
