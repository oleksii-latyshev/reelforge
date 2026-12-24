import { describe, expect, it } from 'bun:test';
import type { FrameVerdict } from '../../services/critique-schemas';
import { frameNotes } from '.';

function frame(scene: number, faults: Partial<FrameVerdict> = {}): FrameVerdict {
  return {
    scene,
    round: 1,
    broken_anatomy: 0.1,
    misses_prompt: 0.1,
    other_character: null,
    passed: true,
    ...faults,
  };
}

describe('frameNotes', () => {
  it('names the faults of weak frames and the drawing that was kept', () => {
    const frames = [
      frame(1),
      frame(2, { round: 2 }),
      frame(3, { round: 3, passed: false, broken_anatomy: 0.8, other_character: 0.9 }),
      frame(4, { passed: false, misses_prompt: 0.7 }),
    ];

    expect(frameNotes({ frames, passed: false })).toEqual([
      'Scene 2: passes. Kept drawing 2.',
      'Scene 3: the body looks wrong, the character looks different. Kept drawing 3.',
      'Scene 4: the image prompt is not shown.',
    ]);
  });
});
