import { describe, expect, it } from 'bun:test';
import { enterMatch, searchLibrary } from '.';

const script = { type: 'script', title: 'Script', description: 'Writes the scenes.' };
const voice = { type: 'voice', title: 'Voice', description: 'Reads the script aloud.' };
const types = [voice, script];
function titlesOf(search: string) {
  return searchLibrary(types, search, true).groups.flatMap((group) =>
    group.types.map(({ title }) => title),
  );
}

describe('searchLibrary', () => {
  it.each([
    ['', ['Script', 'Voice']],
    ['  SCRIPT ', ['Script', 'Voice']],
    ['aloud', ['Voice']],
    ['nothing like this', []],
  ])('finds by title and description: "%s"', (search, titles) => {
    expect(titlesOf(search)).toEqual(titles);
  });

  it('offers a note by its words, but not on an arrow', () => {
    expect(searchLibrary(types, 'canvas', true).hasNote).toBe(true);
    expect(searchLibrary(types, 'canvas', false).hasNote).toBe(false);
  });
});

describe('enterMatch', () => {
  it('adds nothing without a search', () => {
    expect(enterMatch(searchLibrary(types, '  ', true))).toBeNull();
  });

  it('takes the first step as listed', () => {
    expect(enterMatch(searchLibrary(types, 'script', true))).toEqual({
      kind: 'step',
      type: script,
    });
  });

  it('takes the note when no step matches', () => {
    expect(enterMatch(searchLibrary(types, 'note', true))).toEqual({ kind: 'note' });
    expect(enterMatch(searchLibrary(types, 'note', false))).toBeNull();
  });
});
