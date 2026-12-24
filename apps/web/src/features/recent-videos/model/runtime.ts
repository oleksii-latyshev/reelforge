import { Layer } from 'effect';
import { Atom } from 'effect/reactivity';
import { CoreLive } from '@/core/runtime';
import { RecentVideosService } from '../services/recent-videos-service';

export const runtime = Atom.runtime(RecentVideosService.layer.pipe(Layer.provide(CoreLive)));
