import { byId, setText } from './dom.js';

const has = (list: string | undefined, stage: number) =>
  (list ?? '').split(' ').includes(String(stage));

/**
 * Walks a job through the system. The bar of the current stage is a CSS animation, and its end
 * starts the next stage, so leaving the screen, the Pause button and reduced motion only have to
 * stop that animation.
 */
export function playServices() {
  const section = byId('services');
  const row = byId('stages');
  const buttons = [...row.querySelectorAll('button')];
  const parts = [...section.querySelectorAll<HTMLElement | SVGElement>('[data-on]')];
  const toggle = byId('services-play');

  const show = (index: number) => {
    const stage = index + 1;
    buttons.forEach((button, i) => {
      button.ariaCurrent = i === index ? 'step' : null;
    });
    for (const part of parts) {
      part.classList.toggle('on', has(part.dataset.on, stage));
      part.classList.toggle('back', has(part.dataset.back, stage));
    }
    const item = buttons[index]?.parentElement;
    // On a phone the stages are a row to swipe; this moves the row only, never the page.
    if (item)
      row.scrollTo({ left: item.offsetLeft - (buttons[0]?.parentElement?.offsetLeft ?? 0) });
  };
  const pause = (paused: boolean) => {
    section.classList.toggle('paused', paused);
    setText(toggle, paused ? 'Play' : 'Pause');
  };

  buttons.forEach((button, i) => {
    button.addEventListener('click', () => {
      pause(true);
      show(i);
    });
    button.addEventListener('animationend', (event) => {
      if (event.animationName === 'stage') show((i + 1) % buttons.length);
    });
  });
  toggle.addEventListener('click', () => pause(!section.classList.contains('paused')));
  toggle.hidden = false;
  new IntersectionObserver(([entry]) => section.classList.toggle('away', !entry?.isIntersecting), {
    threshold: 0.25,
  }).observe(section);

  section.classList.add('live', 'away');
  show(0);
}
