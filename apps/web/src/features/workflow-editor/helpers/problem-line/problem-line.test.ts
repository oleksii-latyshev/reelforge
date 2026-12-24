import { describe, expect, it } from 'bun:test';
import { problemLine } from '.';

describe('problemLine', () => {
  it('names the scene of a problem', () => {
    expect(problemLine({ scene: 3, text: 'repeats an earlier scene' })).toBe(
      'Scene 3 repeats an earlier scene.',
    );
  });

  it('names the script when the problem belongs to no scene', () => {
    expect(problemLine({ scene: null, text: 'does not follow your instructions' })).toBe(
      'The script does not follow your instructions.',
    );
  });
});
