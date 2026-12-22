import { describe, expect, it } from 'bun:test';
import { byKind, lookOf } from '.';

function typesOf(...names: string[]) {
  return names.map((type) => ({ type }));
}

describe('byKind', () => {
  it('lists the kinds in the order of a run, whatever the order of the types', () => {
    const groups = byKind(typesOf('assemble', 'voice', 'keyframes', 'script', 'topic'));

    expect(groups.map(({ kind }) => kind)).toEqual([
      'Start',
      'Story',
      'Pictures',
      'Sound',
      'Video',
    ]);
  });

  it('keeps the order of the types of one kind and leaves empty kinds out', () => {
    expect(byKind(typesOf('review', 'script'))).toEqual([
      { kind: 'Story', types: typesOf('review', 'script') },
    ]);
  });

  it('puts an unknown type at the start', () => {
    expect(byKind(typesOf('brand-new'))).toEqual([{ kind: 'Start', types: typesOf('brand-new') }]);
    expect(lookOf('brand-new').tone).toBe('start');
  });
});
