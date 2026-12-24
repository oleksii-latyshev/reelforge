import { Layer } from 'effect';
import { Atom } from 'effect/reactivity';
import { CoreLive } from '@/core/runtime';
import { CritiqueService } from '../services/critique-service';
import { FullScreen } from '../services/full-screen';

export const editorRuntime = Atom.runtime(
  Layer.mergeAll(CritiqueService.layer, FullScreen.layer).pipe(Layer.provideMerge(CoreLive)),
);
