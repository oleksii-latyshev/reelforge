// The workflow endpoints of the mock API, with the saved workflows in memory. The import checks only the shape; the real API
// also checks every step, model and setting.

import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Workflow } from '../src/core/workflow-draft/types';

type SavedWorkflow = { id: string; name: string; updated_at: string; workflow: Workflow };

import { readBody, send, sendError } from './mock-http.js';
import { check, defaultWorkflow, nodeTypes } from './mock-workflow.js';

export function savedWorkflows(): (
  id: string | undefined,
  req: IncomingMessage,
  res: ServerResponse,
) => Promise<void> {
  const saved = new Map<string, SavedWorkflow>();

  return async (id, req, res) => {
    if (id === 'check') return send(res, 200, check(await read(req)));
    if (id === 'import') return importFile(await readBody(req), res);
    if (!id && req.method === 'GET') return send(res, 200, [...saved.values()].reverse());
    if (!id) return send(res, 201, store(crypto.randomUUID().slice(0, 8), await read(req), true));
    if (!saved.has(id)) {
      return send(res, 404, {
        code: 'saved_workflow_not_found',
        message: 'This workflow is not saved any more. Open another one.',
      });
    }
    if (req.method === 'PUT') return replace(id, await read(req), res);
    if (req.method === 'DELETE') {
      saved.delete(id);
      res.writeHead(204).end();
      return;
    }
    send(res, 200, saved.get(id));
  };

  function taken(name: string, except: string | null): boolean {
    const names = [...saved.values()].filter(({ id }) => id !== except).map((one) => one.name);
    return [...names, defaultWorkflow().name].some(
      (one) => one.toLowerCase() === name.toLowerCase(),
    );
  }

  function store(id: string, workflow: Workflow, numbered: boolean): SavedWorkflow {
    let { name } = workflow;
    for (let number = 2; numbered && taken(name, id); number += 1) {
      name = `${workflow.name} ${number}`;
    }
    const entry = {
      id,
      name,
      updated_at: new Date().toISOString(),
      workflow: { ...workflow, name },
    };
    saved.delete(id);
    saved.set(id, entry);
    return entry;
  }

  function replace(id: string, workflow: Workflow, res: ServerResponse): void {
    if (taken(workflow.name, id)) {
      const message = `Another workflow is called '${workflow.name}'. Choose another name.`;
      send(res, 409, { code: 'workflow_name_taken', message });
    } else send(res, 200, store(id, workflow, false));
  }
}

async function read(req: IncomingMessage): Promise<Workflow> {
  return JSON.parse(await readBody(req)) as Workflow;
}

function importFile(text: string, res: ServerResponse): void {
  try {
    const workflow = JSON.parse(text) as Workflow;
    const strange = workflow.nodes.find(({ type }) => !nodeTypes.some((one) => one.type === type));
    if (strange) {
      const message = `This Reelforge has no step '${strange.type}', used in the workflow as '${strange.id}'. Update Reelforge, or replace the step where the workflow was made.`;
      sendError(res, 422, 'workflow_file_not_valid', message);
    } else send(res, 200, { ...workflow, notes: workflow.notes ?? [] });
  } catch {
    const message =
      'This file is not JSON, so it is not a workflow. Choose a file exported by Reelforge.';
    sendError(res, 422, 'workflow_file_not_valid', message);
  }
}
