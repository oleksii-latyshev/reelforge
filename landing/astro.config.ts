import tailwindcss from '@tailwindcss/vite';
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
    plugins: [tailwindcss()],
    // three.js is one chunk of about 570 kB, loaded by the worker that draws the story.
    build: { chunkSizeWarningLimit: 700 },
  },
});
