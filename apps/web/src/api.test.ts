import { afterEach, describe, expect, it, mock } from 'bun:test';
import { API_NOT_RUNNING } from '@/core/api';
import { ApiError, getWorkflow } from './api.js';

const realFetch = globalThis.fetch;

function stubFetch(response: Response | Error) {
  const fetch = mock((_path: string, _init?: RequestInit) =>
    response instanceof Error ? Promise.reject(response) : Promise.resolve(response),
  );
  globalThis.fetch = fetch as unknown as typeof globalThis.fetch;
  return fetch;
}

afterEach(() => {
  globalThis.fetch = realFetch;
});

describe('requests', () => {
  it('gets the workflow of a job, or the first template without one', async () => {
    const workflow = { version: 1, name: 'Explainer reel', nodes: [], edges: [], notes: [] };
    const fetch = stubFetch(Response.json(workflow));
    await expect(getWorkflow('a b')).resolves.toEqual(workflow);
    expect(fetch).toHaveBeenCalledWith('/api/jobs/a%20b/workflow', undefined);
    stubFetch(Response.json([{ id: 'explainer-reel', workflow }]));
    await expect(getWorkflow(null)).resolves.toEqual(workflow);
    stubFetch(Response.json([]));
    await expect(getWorkflow(null)).rejects.toThrow(ApiError);
  });

  it('shows the detail the API sends with an error', async () => {
    stubFetch(
      Response.json(
        { detail: 'Ollama is not running. Start it and press Retry.' },
        { status: 503 },
      ),
    );
    await expect(getWorkflow('abc')).rejects.toThrow(
      new ApiError('Ollama is not running. Start it and press Retry.'),
    );
  });

  it('shows the message of an ApiError body', async () => {
    const message = "Another workflow is called 'Reel'. Choose another name.";
    stubFetch(Response.json({ code: 'workflow_name_taken', message }, { status: 409 }));
    await expect(getWorkflow('abc')).rejects.toThrow(new ApiError(message));
  });

  it('says the API is not running when the request cannot reach it', async () => {
    stubFetch(new TypeError('fetch failed'));
    await expect(getWorkflow('abc')).rejects.toThrow(new ApiError(API_NOT_RUNNING));
    stubFetch(new Response('', { status: 502 }));
    await expect(getWorkflow('abc')).rejects.toThrow(new ApiError(API_NOT_RUNNING));
  });

  it('falls back to the status code when the error has no usable detail', async () => {
    stubFetch(Response.json({ detail: [{ msg: 'field required' }] }, { status: 422 }));
    await expect(getWorkflow('abc')).rejects.toThrow('The API answered with error 422.');
  });
});
