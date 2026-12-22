import { markPlain, nightBands, section } from '@/core/dom';
import { createSoundFocus } from '@/core/media';
import { startGallery } from '@/sections/gallery';
import { startInstall } from '@/sections/install';
import { startServices } from '@/sections/services';
import { startStory } from '@/sections/story';
import { startTopBar } from '@/sections/top-bar';
import { readBrowser, storyCapability } from './story-capability';

const focus = createSoundFocus();
startGallery(section('gallery'), focus);
const story = startStory(section('story'), focus);
let topBar: ReturnType<typeof startTopBar> | undefined;

function showPlainSections() {
  markPlain();
  story.showPlain();
  topBar?.recolour();
}

if (storyCapability(readBrowser()) === 'live') {
  try {
    story.play(showPlainSections);
  } catch (error) {
    console.warn('The story did not start', error);
    showPlainSections();
  }
} else showPlainSections();

startServices(section('services'));
startInstall(section('install'));
topBar = startTopBar(section('top-bar'), { story, nights: nightBands() });
