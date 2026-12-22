import { describe, expect, it } from 'bun:test';
import { formatMemory, formatSeconds } from '.';

describe('format', () => {
  it('formats seconds and memory', () => {
    expect(formatSeconds(41.6)).toBe('42 s');
    expect(formatSeconds(120)).toBe('2 min');
    expect(formatMemory(850)).toBe('850 MB');
    expect(formatMemory(2048)).toBe('2.0 GB');
  });
});
