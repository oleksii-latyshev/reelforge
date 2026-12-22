import { describe, expect, it } from 'bun:test';
import { loopOutcome } from '.';

describe('loopOutcome', () => {
  it('says how the loop ended', () => {
    const passed = { max_rounds: 3, scores: [6, 9], ended: 'passed' as const, kept: 2 };
    expect(loopOutcome(passed)).toBe('Passed in round 2 of 3.');
    const limit = { max_rounds: 3, scores: [6, 7, 5], ended: 'limit' as const, kept: 2 };
    expect(loopOutcome(limit)).toBe('No round passed in 3 rounds. Kept round 2, the best score.');
  });
});
