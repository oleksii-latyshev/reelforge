import type { ErrorCode } from '../../../src/core/api/bindings/openapi';

export type Call = {
  method: string;
  path: string;
  segments: string[];
  body: string;
};

export type Reply = { status: number; type: string; body: string | Buffer };

export function json(status: number, value: unknown): Reply {
  return { status, type: 'application/json', body: JSON.stringify(value) };
}

export function refusal(status: number, code: ErrorCode, message: string): Reply {
  return json(status, { code, message });
}

export function parsed(call: Call): unknown {
  return call.body ? JSON.parse(call.body) : undefined;
}
