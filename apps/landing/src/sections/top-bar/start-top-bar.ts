import { findAll, isPlain } from '@/core/dom';

type StoryGround = {
  stage: HTMLElement;
  isNight: () => boolean;
  bottom: () => number;
  showHow: () => void;
};

type Grounds = { story: StoryGround; nights: HTMLElement[] };

export function startTopBar(root: HTMLElement, { story, nights }: Grounds) {
  function overNight() {
    const middle = root.offsetHeight / 2;
    return nights.some((night) => {
      const { top, bottom } = night.getBoundingClientRect();
      return top < middle && bottom > middle;
    });
  }
  function recolour() {
    const past = isPlain() || story.bottom() < root.offsetHeight;
    root.toggleAttribute('data-solid', past);
    root.toggleAttribute('data-night', past ? overNight() : story.isNight());
  }
  for (const button of findAll(root, '[data-how]')) button.addEventListener('click', story.showHow);
  new MutationObserver(recolour).observe(story.stage, { attributeFilter: ['data-night'] });
  addEventListener('scroll', recolour, { passive: true });
  recolour();
  return { recolour };
}
