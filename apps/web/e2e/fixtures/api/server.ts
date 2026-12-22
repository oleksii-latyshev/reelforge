import { existsSync, statSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { createServer, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { FakeApi } from './fake-api';

const DIST = fileURLToPath(new URL('../../../dist', import.meta.url));
const TYPES: Record<string, string> = {
  '.css': 'text/css',
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
};

export type Server = { url: string; close: () => Promise<void> };

async function sendFile(response: ServerResponse, path: string): Promise<void> {
  const wanted = join(DIST, normalize(path));
  const found = existsSync(wanted) && statSync(wanted).isFile();
  if (!found && extname(path)) {
    response.writeHead(404).end();
    return;
  }
  const file = found ? wanted : join(DIST, 'index.html');
  response.writeHead(200, { 'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream' });
  response.end(await readFile(file));
}

export async function startServer(api: FakeApi): Promise<Server> {
  if (!existsSync(join(DIST, 'index.html'))) {
    throw new Error('apps/web/dist is missing. Run `bun run test:e2e`, which builds it first.');
  }
  const server = createServer((request, response) => {
    const url = new URL(request.url ?? '/', 'http://fake');
    const work = url.pathname.startsWith('/api/')
      ? api.serve(request, response, url)
      : sendFile(response, url.pathname);
    work.catch((error: unknown) => {
      api.unhandled.push(`${request.method} ${url.pathname} crashed: ${String(error)}`);
      response.destroy();
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  return {
    url: `http://127.0.0.1:${port}`,
    close: () =>
      new Promise((resolve) => {
        api.jobs.close();
        server.close(() => resolve());
        server.closeAllConnections();
      }),
  };
}
