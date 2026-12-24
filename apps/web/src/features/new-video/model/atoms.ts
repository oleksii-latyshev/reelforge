import { Atom } from 'effect/reactivity';

export type Mode = 'one' | 'several';

export const modeAtom = Atom.keepAlive(Atom.make<Mode>('one'));

export const batchTextAtom = Atom.keepAlive(Atom.make(''));

export const queuedCountAtom = Atom.keepAlive(Atom.make<number | null>(null));
