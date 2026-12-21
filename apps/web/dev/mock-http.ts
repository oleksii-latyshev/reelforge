// Reading requests and writing JSON and server-sent events for the mock API.

import type { IncomingMessage, ServerResponse } from 'node:http';

export function write(res: ServerResponse, event: string, data: unknown): void {
  res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
}

export function send(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(body));
}

export function sendError(
  res: ServerResponse,
  status: number,
  code: string,
  message: string,
): void {
  send(res, status, { code, message });
}

export function sendNoJob(res: ServerResponse): void {
  sendError(
    res,
    404,
    'job_not_found',
    'This job does not exist. It may be from before the mock restarted.',
  );
}

export async function readBody(req: IncomingMessage): Promise<string> {
  let body = '';
  for await (const chunk of req) body += String(chunk);
  return body || '{}';
}
