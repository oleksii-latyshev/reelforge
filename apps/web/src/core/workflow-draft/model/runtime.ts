import { Layer } from 'effect';
import { Atom } from 'effect/reactivity';
import { BrowserFiles } from '@/core/browser-files';
import { CoreLive } from '@/core/runtime';
import { SavedWorkflowsService } from '../services/saved-workflows-service';
import { WorkflowService } from '../services/workflow-service';

export const draftRuntime = Atom.runtime(
  Layer.mergeAll(WorkflowService.layer, SavedWorkflowsService.layer).pipe(
    Layer.provideMerge(Layer.mergeAll(CoreLive, BrowserFiles.layer)),
  ),
);
