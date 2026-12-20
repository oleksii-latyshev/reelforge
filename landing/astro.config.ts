import { defineConfig } from 'astro/config';

export default defineConfig({
  site: 'https://oleksii-latyshev.github.io',
  base: '/reelforge/',
  trailingSlash: 'always',
  build: {
    // All CSS is inside the page: nothing blocks the first paint.
    inlineStylesheets: 'always',
  },
  vite: {
    // three.js is one chunk of about 570 kB that loads only once the reader starts the story.
    build: { chunkSizeWarningLimit: 700 },
  },
});
