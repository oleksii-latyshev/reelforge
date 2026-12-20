import { byId, setText } from './dom.js';
import { playServices } from './services.js';
import { makeSound } from './sound.js';
import { playStory } from './story/story.js';
import { progressAt } from './story/timeline.js';

const root = document.documentElement;
const track = byId('track');
const stage = byId('stage');
const copies = [...document.querySelectorAll<HTMLElement>('.copy')];
const sound = makeSound([...document.querySelectorAll<HTMLVideoElement>('.reel video')]);
const isFlat = () => root.classList.contains('flat');

/** Without WebGL, or when the reader asked for less motion, the story is ordinary sections. */
function showSections() {
  root.classList.add('flat');
  byId('opening').remove();
  for (const copy of copies) copy.removeAttribute('style');
  stage.removeAttribute('style');
  stage.classList.remove('dark');
  sound.film.poster = 'media/octopus-1.jpg';
  sound.film.controls = true;
  sound.filmButton.hidden = true;
  copies[6]?.append(sound.film);
}

if (isFlat()) showSections();
else playStory(copies, sound, showSections);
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
