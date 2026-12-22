import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';

const mockApi: Plugin = {
  name: 'reelforge-mock-api',
  apply: 'serve',
  async configureServer(server) {
    const { serveMockApi } = await server.ssrLoadModule('/dev/mock-api.ts');
    serveMockApi(server);
  },
};

// `vite --mode mock` answers /api from an in-memory mock instead of proxying to the API.
export default defineConfig(({ mode }) => ({
  plugins: [react(), tailwindcss(), mode === 'mock' ? mockApi : null],
  resolve: { alias: { '@': new URL('./src', import.meta.url).pathname } },
  server: mode === 'mock' ? {} : { proxy: { '/api': 'http://127.0.0.1:8000' } },
}));
