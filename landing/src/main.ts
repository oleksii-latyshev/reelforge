import { byId, setText } from './dom.js';
import { playServices } from './services.js';
import { makeSound } from './sound.js';
import { makePage } from './story/page.js';
import { playheadAt, progressAt } from './story/timeline.js';

const root = document.documentElement;
const track = byId('track');
const stage = byId('stage');
const copies = [...document.querySelectorAll<HTMLElement>('.copy')];
const sound = makeSound([...document.querySelectorAll<HTMLVideoElement>('.reel video')]);
const isFlat = () => root.classList.contains('flat');

/** Without WebGL, or when the reader asked for less motion, the story is ordinary sections. */
function showSections() {
  root.classList.add('flat');
  for (const copy of copies) copy.removeAttribute('style');
  stage.removeAttribute('style');
  stage.classList.remove('dark');
  sound.film.poster = 'media/octopus-1.jpg';
  sound.film.controls = true;
  sound.filmButton.hidden = true;
  copies[6]?.append(sound.film);
}

/**
 * The text follows the scroll from the start. three.js and the pictures are heavy, so they load at
 * the reader's first move; until then the opening is a picture of the same scene.
 */
function tellStory() {
  const page = makePage(copies);
  const progress = () => (scrollY - track.offsetTop) / (track.offsetHeight - innerHeight);
  const drawPage = () => page.draw(playheadAt(progress()), 0);
  const waiting = new AbortController();
  const { signal } = waiting;

  const start = async () => {
    waiting.abort();
    try {
      const { playStory } = await import('./story/story.js');
      playStory({ page, progress, sound });
      removeEventListener('scroll', drawPage);
    } catch (error) {
      console.warn('No 3D: showing the story as sections', error);
      removeEventListener('scroll', drawPage);
      showSections();
    }
  };
  for (const move of ['pointermove', 'pointerdown', 'touchstart', 'wheel', 'keydown', 'scroll']) {
    addEventListener(move, start, { passive: true, signal });
  }
  addEventListener('scroll', drawPage, { passive: true });
  drawPage();
  if (scrollY > 0) void start();
}

if (isFlat()) showSections();
else tellStory();
playServices();

const showHow = () => {
  if (isFlat()) {
    copies[1]?.scrollIntoView();
    return;
  }
  scrollTo({ top: track.offsetTop + progressAt(1, 0.3) * (track.offsetHeight - innerHeight) });
};
for (const button of document.querySelectorAll('[data-to]')) {
  button.addEventListener('click', showHow);
}

const copy = byId('copy');
copy.addEventListener('click', () => {
  navigator.clipboard.writeText(byId('commands').textContent).then(
    () => setText(copy, 'Copied'),
    () => setText(copy, 'Select the text to copy it'),
  );
});

// The bar at the top takes the colour of the ground under it.
const bar = byId('top');
const nights = [...document.querySelectorAll('.night')];
const colourBar = () => {
  const middle = bar.offsetHeight / 2;
  const overNight = nights.some((night) => {
    const { top, bottom } = night.getBoundingClientRect();
    return top < middle && bottom > middle;
  });
  const past = isFlat() || track.getBoundingClientRect().bottom < bar.offsetHeight;
  bar.classList.toggle('solid', past);
  bar.classList.toggle('dark', past ? overNight : stage.classList.contains('dark'));
};
new MutationObserver(colourBar).observe(stage, { attributeFilter: ['class'] });
addEventListener('scroll', colourBar, { passive: true });
colourBar();
