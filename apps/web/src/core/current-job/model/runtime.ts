import { Layer } from 'effect';
import { Atom } from 'effect/reactivity';
import { CoreLive } from '@/core/runtime';
import { JobsService } from '../services/jobs-service';

export const runtime = Atom.runtime(JobsService.layer.pipe(Layer.provideMerge(CoreLive)));
