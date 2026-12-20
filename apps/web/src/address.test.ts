import { describe, expect, it } from 'vitest';
import { readAddress, writeAddress } from './address.js';

describe('address', () => {
  it('round-trips the job and the tab', () => {
    const address = { job: 'a b', tab: 'workflow' } as const;
    expect(readAddress(writeAddress(address))).toEqual(address);
  });

  it('is empty for a new video and falls back to the Video tab', () => {
    expect(writeAddress({ job: null, tab: 'video' })).toBe('');
    expect(readAddress('?view=other')).toEqual({ job: null, tab: 'video' });
  });
});
