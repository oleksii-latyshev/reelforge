import { Effect, Layer } from 'effect';
import { Api, type ApiRequest, type ApiResponse, ApiUnreachable } from '@/core/api';

export type Stored = { id: string; name: string };

const NAME_TAKEN = {
  code: 'workflow_name_taken',
  message: "Another workflow is called 'Night'. Choose another name.",
};

export function draftOf(name: string) {
  return { version: 1, name, nodes: [], edges: [], notes: [] };
}

function respond(status: number, body: unknown): Effect.Effect<ApiResponse> {
  return Effect.succeed({ status, text: JSON.stringify(body) });
}

function summary({ id, name }: Stored) {
  return { id, name, updated_at: '2026-01-01T00:00:00Z' };
}

function full(one: Stored) {
  return { ...summary(one), workflow: draftOf(one.name) };
}

function nameIn(body: unknown): string {
  return (body as { name: string }).name;
}

function change(store: Stored[], found: Stored, { method, body }: ApiRequest) {
  if (method === 'GET') return respond(200, full(found));
  if (method === 'DELETE') {
    store.splice(store.indexOf(found), 1);
    return Effect.succeed({ status: 204, text: '' });
  }
  if (store.some((one) => one.id !== found.id && one.name === nameIn(body))) {
    return respond(409, NAME_TAKEN);
  }
  found.name = nameIn(body);
  return respond(200, full(found));
}

function serve(store: Stored[], request: ApiRequest) {
  const id = request.path.split('/')[3];
  if (request.method === 'GET' && !id) return respond(200, store.map(summary));
  if (request.method === 'POST') {
    const created = { id: `new-${store.length}`, name: nameIn(request.body) };
    store.push(created);
    return respond(201, full(created));
  }
  const found = store.find((one) => one.id === id);
  if (!found) return respond(404, { code: 'saved_workflow_not_found', message: 'Gone.' });
  return change(store, found, request);
}

export function fakeApi(initial: Stored[]) {
  const store = [...initial];
  return Layer.succeed(Api, { request: (request) => serve(store, request) });
}

export function unreachableApi() {
  return Layer.succeed(Api, {
    request: () => Effect.fail(new ApiUnreachable({ status: null })),
  });
}
