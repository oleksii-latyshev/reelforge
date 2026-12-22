import { describe, expect, it } from 'bun:test';
import { actionAtom, draftErrorMessage, loadedAtom } from '@/core/workflow-draft';
import { copyAtom, exportAtom, importAtom } from '../model/atoms';
import { makeDraft, ok, settle, workflowNamed } from './fake-api';

function state({ registry }: ReturnType<typeof makeDraft>) {
  return registry.get(actionAtom('dialog'));
}

describe('sharing a workflow', () => {
  it('exports the canvas as a named file', async () => {
    const draft = makeDraft();
    await settle();
    draft.registry.set(exportAtom, null);
    await settle();
    expect(draft.downloads.map(({ name }) => name)).toEqual(['explainer-reel.workflow.json']);
    expect(state(draft).said).toBe('Exported to your downloads.');
  });

  it('copies the canvas as JSON', async () => {
    const draft = makeDraft();
    await settle();
    draft.registry.set(copyAtom, null);
    await settle();
    expect(JSON.parse(draft.copied[0] ?? '').name).toBe('Explainer reel');
    expect(state(draft).said).toBe('Copied as JSON.');
  });

  it('says to export a file when the browser refuses to copy', async () => {
    const draft = makeDraft(undefined, { isClipboardRefused: true });
    await settle();
    draft.registry.set(copyAtom, null);
    await settle();
    const { failure } = state(draft);
    expect(failure && draftErrorMessage(failure)).toBe(
      'The browser did not allow copying. Export a file instead.',
    );
  });

  it('imports a file once for a double click, sends it as it is and opens it', async () => {
    const draft = makeDraft();
    await settle();
    const release = draft.hold(({ path }) => path === '/api/workflows/import');
    const file = new Blob(['{}'], { type: 'application/json' });
    let closed = 0;
    draft.registry.set(importAtom, { file, onDone: () => closed++ });
    draft.registry.set(importAtom, { file, onDone: () => closed++ });
    await settle();
    release(ok(workflowNamed('From a friend')));
    await settle();
    const sent = draft.sent('POST', '/api/workflows/import');
    expect(sent.map((request) => request.file)).toEqual([file]);
    expect(closed).toBe(1);
    expect(draft.registry.get(loadedAtom)?.workflow.name).toBe('From a friend');
  });
});
