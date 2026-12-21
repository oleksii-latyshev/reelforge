import { Layer } from 'effect';
import { Atom } from 'effect/reactivity';
import { CoreLive } from '@/core/runtime';
import { SavedWorkflowsService } from '../services/saved-workflows-service';

export const runtime = Atom.runtime(SavedWorkflowsService.layer.pipe(Layer.provide(CoreLive)));
