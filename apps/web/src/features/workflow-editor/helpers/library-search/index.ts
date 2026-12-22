import type { NodeType } from '@/core/api';
import { byKind } from '../step-look';

export type LibraryEntry = Pick<NodeType, 'type' | 'title' | 'description'>;

const NOTE_SEARCH_TEXT = 'note text on the canvas';

export function searchLibrary<Entry extends LibraryEntry>(
  types: readonly Entry[],
  search: string,
  canAddNote: boolean,
) {
  const words = search.trim().toLowerCase();
  const found = types.filter(({ title, description }) =>
    `${title} ${description}`.toLowerCase().includes(words),
  );
  return {
    words,
    groups: byKind(found),
    hasNote: canAddNote && NOTE_SEARCH_TEXT.includes(words),
  };
}

export function enterMatch<Entry extends LibraryEntry>(
  result: ReturnType<typeof searchLibrary<Entry>>,
): { kind: 'step'; type: Entry } | { kind: 'note' } | null {
  if (!result.words) return null;
  const type = result.groups[0]?.types[0];
  if (type) return { kind: 'step', type };
  return result.hasNote ? { kind: 'note' } : null;
}
