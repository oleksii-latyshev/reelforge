import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { mockApi } from './dev/mock-api.js';

// `vite --mode mock` answers /api from an in-memory mock instead of proxying to the API.
export default defineConfig(({ mode }) => ({
  plugins: [react(), tailwindcss(), mode === 'mock' ? mockApi() : null],
  resolve: { alias: { '@': new URL('./src', import.meta.url).pathname } },
  server: mode === 'mock' ? {} : { proxy: { '/api': 'http://127.0.0.1:8000' } },
}));
