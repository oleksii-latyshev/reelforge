import { Atom } from 'effect/reactivity';
import { type Edits, NO_EDITS } from '../helpers/edits';
import type { SavedWorkflow, Workflow } from '../types';

export type Replacement =
  | {
      readonly kind: 'canvas';
      readonly saved: SavedWorkflow | null;
      readonly workflow: Workflow | null;
    }
  | { readonly kind: 'new-video'; readonly onLeft: () => void };

export const editsAtom = Atom.keepAlive(Atom.make<Edits>(NO_EDITS));

export const savedAtom = Atom.keepAlive(Atom.make<SavedWorkflow | null>(null));

export const addressedAtom = Atom.keepAlive(Atom.make<string | null>(null));

export const leavingAtom = Atom.keepAlive(Atom.make<Replacement | null>(null));

export const latestRequestAtom = Atom.keepAlive(Atom.make(0));

export const canvasVersionAtom = Atom.keepAlive(Atom.make(0));
