import { find, findAll, setText } from '@/core/dom';

function names(list: string | undefined, stage: number) {
  return (list ?? '').split(' ').includes(String(stage));
}

export function startServices(root: HTMLElement) {
  const row = find(root, '#stages');
  const buttons = findAll<HTMLButtonElement>(row, 'button');
  const parts = findAll<HTMLElement | SVGElement>(root, '[data-stages]');
  const toggle = find(root, '#services-play');

  function show(index: number) {
    const stage = index + 1;
    buttons.forEach((button, i) => {
      button.ariaCurrent = i === index ? 'step' : null;
    });
    for (const part of parts) {
      part.toggleAttribute('data-lit', names(part.dataset.stages, stage));
      part.toggleAttribute('data-back', names(part.dataset.return, stage));
    }
    const item = buttons[index]?.parentElement;
    if (item)
      row.scrollTo({ left: item.offsetLeft - (buttons[0]?.parentElement?.offsetLeft ?? 0) });
  }
  function pause(paused: boolean) {
    root.toggleAttribute('data-running', !paused);
    setText(toggle, paused ? 'Play' : 'Pause');
  }

  buttons.forEach((button, i) => {
    button.addEventListener('click', () => {
      pause(true);
      show(i);
    });
    button.addEventListener('animationend', (event) => {
      if (event.animationName === 'stage') show((i + 1) % buttons.length);
    });
  });
  toggle.addEventListener('click', () => pause(root.hasAttribute('data-running')));
  toggle.hidden = false;
  new IntersectionObserver(([entry]) => root.toggleAttribute('data-away', !entry?.isIntersecting), {
    threshold: 0.25,
  }).observe(root);

  root.toggleAttribute('data-running', true);
  root.toggleAttribute('data-away', true);
  show(0);
}
