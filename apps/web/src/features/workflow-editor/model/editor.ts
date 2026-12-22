import { Atom } from 'effect/reactivity';
import { type EditorState, NEW_EDITOR } from '../helpers/editor-state';

export const editorAtom = Atom.family((_canvas: string) =>
  Atom.setIdleTTL(Atom.make<EditorState>(NEW_EDITOR), 0),
);
