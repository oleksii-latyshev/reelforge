import { describe, expect, it } from 'bun:test';
import { Effect, Layer } from 'effect';
import { AtomRegistry, Reactivity } from 'effect/reactivity';
import { Api, type ApiRequest } from '@/core/api';
import { BrowserFiles } from '@/core/browser-files';
import {
  changeWorkflowAtom,
  disconnect,
  draftRuntime,
  loadedAtom,
  SavedWorkflowsService,
  WorkflowService,
} from '@/core/workflow-draft';
import { defaultWorkflow, nodeTypes } from '../../../../dev/mock-workflow';
import { addNoteAtom, addStepAtom, connectAtom, removeAtom } from '../model/commands';
import { editorAtom } from '../model/editor';

const TEMPLATES = [{ id: 'explainer-reel', workflow: defaultWorkflow() }];
const NO_PROBLEMS = { problems: [], peak: null, limit_gb: 11, unmeasured: [], unused: [] };

function answer({ path }: ApiRequest): unknown {
  if (path === '/api/workflows/templates') return TEMPLATES;
  if (path === '/api/nodes') return nodeTypes;
  return NO_PROBLEMS;
}

async function aCanvas() {
  const api = Layer.succeed(Api, {
    request: (request) =>
      Effect.sync(() => ({ status: 200, text: JSON.stringify(answer(request)) })),
  });
  const files = Layer.succeed(BrowserFiles, {
    copyText: () => Effect.void,
    download: () => Effect.void,
  });
  const services = Layer.mergeAll(WorkflowService.layer, SavedWorkflowsService.layer);
  const registry = AtomRegistry.make({
    initialValues: [
      [
        draftRuntime.layer,
        services.pipe(
          Layer.provideMerge(Layer.mergeAll(api, files)),
          Layer.provideMerge(Reactivity.layer),
        ),
      ],
    ],
  });
  registry.mount(loadedAtom);
  registry.mount(editorAtom('new'));
  await new Promise((resolve) => setTimeout(resolve, 15));
  function steps() {
    return registry.get(loadedAtom)?.workflow.nodes.map(({ id }) => id) ?? [];
  }
  return { registry, steps, editor: () => registry.get(editorAtom('new')) };
}

describe('the editor commands', () => {
  it('opens the panel of an added step and says it was added', async () => {
    const { registry, steps, editor } = await aCanvas();
    const review = nodeTypes.find(({ type }) => type === 'review');
    if (!review) throw new Error('The mock has no review step');

    registry.set(addStepAtom, { canvas: 'new', type: review, arrow: null });

    expect(steps()).toContain('review');
    expect(editor()).toMatchObject({ selected: 'review', takeFocus: true, said: 'Review added.' });
  });

  it('deletes a step or a note by its name and closes its panel', async () => {
    const { registry, steps, editor } = await aCanvas();

    registry.set(removeAtom, { canvas: 'new', id: 'depth' });

    expect(steps()).not.toContain('depth');
    expect(editor()).toMatchObject({
      selected: null,
      said: 'Depth deleted. Undo brings it back.',
    });

    registry.set(addNoteAtom, { canvas: 'new' });
    registry.set(removeAtom, { canvas: 'new', id: editor().selected ?? '' });

    expect(registry.get(loadedAtom)?.workflow.notes).toEqual([]);
    expect(editor().said).toBe('Note deleted. Undo brings it back.');
  });

  it('opens the step that got a connection the canvas does not draw', async () => {
    const { registry, editor } = await aCanvas();
    const workflow = registry.get(loadedAtom)?.workflow ?? defaultWorkflow();
    registry.set(changeWorkflowAtom, { workflow: disconnect(workflow, 'assemble.script') });

    registry.set(connectAtom, { canvas: 'new', arrow: { source: 'script', target: 'assemble' } });

    expect(registry.get(loadedAtom)?.workflow.edges).toContainEqual({
      from: 'script.script',
      to: 'assemble.script',
      max_rounds: null,
    });
    expect(editor().selected).toBe('assemble');
  });
});
