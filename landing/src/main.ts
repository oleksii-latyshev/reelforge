import { WebGLRenderer } from 'three';
import { fillGallery, fillMemory, fillWords } from './content.js';
import { byId, setText } from './dom.js';
import { makeSound } from './sound.js';
import { playStory } from './story/story.js';
import { progressAt } from './story/timeline.js';

const copies = [...document.querySelectorAll<HTMLElement>('.copy')];
const words = fillWords();
fillMemory();
const sound = makeSound(fillGallery());
const track = byId('track');

/** Without WebGL, or when the reader asked for less motion, the story is ordinary sections. */
function makeRenderer(): WebGLRenderer | undefined {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined;
  try {
    return new WebGLRenderer({
      canvas: byId<HTMLCanvasElement>('world'),
      antialias: true,
      alpha: true,
    });
  } catch (error) {
    console.warn('No WebGL: showing the story as sections', error);
    return undefined;
  }
}

const renderer = makeRenderer();
if (renderer) {
  playStory(renderer, { copies, words, sound });
} else {
  document.documentElement.classList.add('flat');
  sound.film.controls = true;
  sound.filmButton.hidden = true;
  copies[6]?.append(sound.film);
}

const behavior = renderer ? 'smooth' : 'instant';
const showHow = () => {
  if (!renderer) {
    copies[1]?.scrollIntoView();
    return;
  }
  const top = track.offsetTop + progressAt(1, 0.3) * (track.offsetHeight - innerHeight);
  scrollTo({ top, behavior });
};
for (const button of document.querySelectorAll('[data-to]')) {
  button.addEventListener('click', showHow);
}
byId('to-videos').addEventListener('click', () => byId('videos').scrollIntoView({ behavior }));

const copy = byId('copy');
copy.addEventListener('click', () => {
  navigator.clipboard.writeText(byId('commands').textContent).then(
    () => setText(copy, 'Copied'),
    () => setText(copy, 'Select the text to copy it'),
  );
});

// The bar at the top takes the colour of the ground under it.
const bar = byId('top');
const end = byId('end');
const colourBar = () => {
  const storyEnd = track.offsetTop + track.offsetHeight - bar.offsetHeight;
  const overEnd = end.getBoundingClientRect().top < bar.offsetHeight / 2;
  const past = !renderer || scrollY > storyEnd;
  bar.classList.toggle('solid', past);
  bar.classList.toggle('dark', past ? overEnd : byId('stage').classList.contains('dark'));
};
new MutationObserver(colourBar).observe(byId('stage'), { attributeFilter: ['class'] });
addEventListener('scroll', colourBar, { passive: true });
colourBar();
