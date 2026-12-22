import { describe, expect, it } from 'bun:test';
import { opensStep, stepCommand } from '.';

const plain = { key: '', metaKey: false, ctrlKey: false, altKey: false };

describe('a key on a step', () => {
  it('deletes or moves it', () => {
    expect(stepCommand({ ...plain, key: 'Delete' })).toEqual({ kind: 'remove' });
    expect(stepCommand({ ...plain, key: 'Backspace' })).toEqual({ kind: 'remove' });
    expect(stepCommand({ ...plain, key: 'ArrowUp' })).toEqual({
      kind: 'move',
      by: { x: 0, y: -20 },
    });
  });

  it('leaves a shortcut and any other key alone', () => {
    expect(stepCommand({ ...plain, key: 'ArrowUp', metaKey: true })).toBeNull();
    expect(stepCommand({ ...plain, key: 'a' })).toBeNull();
  });

  it('opens it with Enter or Space', () => {
    expect([' ', 'Enter', 'Tab'].map((key) => opensStep({ ...plain, key }))).toEqual([
      true,
      true,
      false,
    ]);
  });
});
