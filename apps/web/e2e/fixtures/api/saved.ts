import type { SavedWorkflowBody, Workflow } from '../../../src/core/api/bindings/openapi';
import { aWorkflow } from '../../data/builders';
import { type Call, json, parsed, type Reply, refusal } from './http';

const UPDATED_AT = '2026-05-04T10:30:00Z';

export class FakeSaved {
  readonly #entries = new Map<string, SavedWorkflowBody>();
  #count = 0;

  add(name: string, workflow: Workflow = aWorkflow({ name })): SavedWorkflowBody {
    this.#count += 1;
    return this.#store(`saved-${this.#count}`, { ...workflow, name });
  }

  get all(): SavedWorkflowBody[] {
    return [...this.#entries.values()];
  }

  handle(call: Call): Reply | null {
    const [, id] = call.segments;
    if (!id && call.method === 'GET') return json(200, this.#summaries());
    if (!id && call.method === 'POST') return this.#create(parsed(call) as Workflow);
    if (!id) return null;
    const found = this.#entries.get(id);
    if (!found) {
      return refusal(404, 'saved_workflow_not_found', 'This workflow is not saved any more.');
    }
    if (call.method === 'GET') return json(200, found);
    if (call.method === 'PUT') return this.#replace(id, parsed(call) as Workflow);
    if (call.method !== 'DELETE') return null;
    this.#entries.delete(id);
    return { status: 204, type: 'application/json', body: '' };
  }

  #summaries() {
    return this.all.reverse().map(({ id, name, updated_at }) => ({ id, name, updated_at }));
  }

  #taken(name: string, except: string | null): boolean {
    const others = this.all.filter(({ id }) => id !== except).map((one) => one.name);
    return [...others, aWorkflow().name].some((one) => one.toLowerCase() === name.toLowerCase());
  }

  #create(workflow: Workflow): Reply {
    let { name } = workflow;
    for (let number = 2; this.#taken(name, null); number += 1) name = `${workflow.name} ${number}`;
    return json(201, this.add(name, workflow));
  }

  #replace(id: string, workflow: Workflow): Reply {
    if (this.#taken(workflow.name, id)) {
      const message = `Another workflow is called '${workflow.name}'. Choose another name.`;
      return refusal(409, 'workflow_name_taken', message);
    }
    return json(200, this.#store(id, workflow));
  }

  #store(id: string, workflow: Workflow): SavedWorkflowBody {
    const entry = { id, name: workflow.name, updated_at: UPDATED_AT, workflow };
    this.#entries.set(id, entry);
    return entry;
  }
}
