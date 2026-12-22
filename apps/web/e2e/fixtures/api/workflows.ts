import type { Workflow, WorkflowCheck } from '../../../src/core/api/bindings/openapi';
import { aCheck, allTemplates, nodeTypes } from '../../data/builders';
import { type Call, json, parsed, type Reply, refusal } from './http';

export class FakeWorkflows {
  readonly checked: Workflow[] = [];
  readonly imported: string[] = [];
  #check: WorkflowCheck = aCheck();
  #held: Promise<WorkflowCheck> | null = null;
  readonly #available = new Set<string>();

  answerCheckWith(check: WorkflowCheck): void {
    this.#check = check;
  }

  makeAvailable(provider: string): void {
    this.#available.add(provider);
  }

  holdNextCheck() {
    const { promise, resolve } = Promise.withResolvers<WorkflowCheck>();
    this.#held = promise;
    return { release: resolve };
  }

  handle(call: Call): Reply | Promise<Reply> | null {
    const [resource, action] = call.segments;
    if (call.method === 'GET' && resource === 'nodes') return json(200, this.#nodeTypes());
    if (call.method === 'GET' && action === 'templates') return json(200, allTemplates());
    if (call.method === 'POST' && action === 'check') {
      this.checked.push(parsed(call) as Workflow);
      return this.#answerCheck();
    }
    if (call.method === 'POST' && action === 'import') return this.#import(call.body);
    return null;
  }

  #nodeTypes() {
    return nodeTypes.map((type) => ({
      ...type,
      providers: type.providers.map((provider) =>
        this.#available.has(provider.id) ? { ...provider, available: true } : provider,
      ),
    }));
  }

  #answerCheck(): Reply | Promise<Reply> {
    const held = this.#held;
    this.#held = null;
    return held === null ? json(200, this.#check) : held.then((check) => json(200, check));
  }

  #import(file: string): Reply {
    this.imported.push(file);
    try {
      return json(200, JSON.parse(file));
    } catch (error) {
      if (!(error instanceof SyntaxError)) throw error;
      return refusal(
        422,
        'workflow_file_not_valid',
        'This file is not JSON, so it is not a workflow. Choose a file exported by Reelforge.',
      );
    }
  }
}
