import type { IncomingMessage, ServerResponse } from 'node:http';
import type { ErrorCode } from '../../../src/core/api/bindings/openapi';
import { type Call, json, parsed, type Reply, refusal } from './http';
import { FakeJobs } from './jobs';
import { FakeSaved } from './saved';
import { FakeWorkflows } from './workflows';

export type Recorded = { method: string; path: string; body: unknown };

export class FakeApi {
  readonly jobs = new FakeJobs();
  readonly saved = new FakeSaved();
  readonly workflows = new FakeWorkflows();
  readonly calls: Recorded[] = [];
  readonly unhandled: string[] = [];
  readonly expectedFailures: string[] = [];
  readonly #refusals = new Map<string, Reply>();
  #down = false;

  refuseOnce(path: string, status: number, code: ErrorCode, message: string): void {
    this.#refusals.set(path, refusal(status, code, message));
    this.expectFailedRequest(path);
  }

  expectFailedRequest(path: string): void {
    this.expectedFailures.push(path);
  }

  goDown(): void {
    this.#down = true;
  }

  comeBack(): void {
    this.#down = false;
  }

  bodies(method: string, path: string): unknown[] {
    return this.calls
      .filter((call) => call.method === method && call.path === path)
      .map(({ body }) => body);
  }

  async serve(request: IncomingMessage, response: ServerResponse, url: URL): Promise<void> {
    const call = await readCall(request, url);
    const body = call.path === '/api/workflows/import' ? call.body : parsed(call);
    this.calls.push({ method: call.method, path: call.path, body });
    if (this.#down) {
      response.writeHead(502).end();
      return;
    }
    const [resource, id, action] = call.segments;
    if (call.method === 'GET' && resource === 'jobs' && id && action === 'events') {
      const refused = this.jobs.stream(id, response);
      if (refused) reply(response, refused);
      return;
    }
    const refused = this.#refusals.get(call.path);
    this.#refusals.delete(call.path);
    reply(response, refused ?? (await this.#route(call)) ?? this.#missing(call));
  }

  #route(call: Call): Reply | Promise<Reply> | null {
    const [resource, id] = call.segments;
    if (resource === 'jobs') return this.jobs.handle(call);
    if (resource === 'nodes') return this.workflows.handle(call);
    if (resource !== 'workflows') return null;
    const isTool = id === 'templates' || id === 'check' || id === 'import';
    return isTool ? this.workflows.handle(call) : this.saved.handle(call);
  }

  #missing(call: Call): Reply {
    this.unhandled.push(`${call.method} ${call.path}`);
    return json(501, {});
  }
}

async function readCall(request: IncomingMessage, url: URL): Promise<Call> {
  const chunks: Buffer[] = [];
  for await (const chunk of request) chunks.push(chunk as Buffer);
  return {
    method: request.method ?? 'GET',
    path: url.pathname,
    segments: url.pathname.split('/').slice(2).map(decodeURIComponent),
    body: Buffer.concat(chunks).toString('utf8'),
  };
}

function reply(response: ServerResponse, { status, type, body }: Reply): void {
  response.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-cache' });
  response.end(body);
}
