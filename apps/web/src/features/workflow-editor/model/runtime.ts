import { Layer } from 'effect';
import { Atom } from 'effect/reactivity';
import { CoreLive } from '@/core/runtime';
import { CritiqueService } from '../services/critique-service';

export const editorRuntime = Atom.runtime(CritiqueService.layer.pipe(Layer.provideMerge(CoreLive)));
