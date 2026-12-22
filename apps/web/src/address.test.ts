import { describe, expect, it } from 'bun:test';
import { readAddress, writeAddress } from './address.js';

describe('address', () => {
  it('round-trips the job, the saved workflow and the tab', () => {
    const address = { job: 'a b', workflow: 'c', tab: 'workflow' } as const;
    expect(readAddress(writeAddress(address))).toEqual(address);
  });

  it('is empty for a new video and falls back to the Video tab', () => {
    expect(writeAddress({ job: null, workflow: null, tab: 'video' })).toBe('');
    expect(readAddress('?view=other')).toEqual({
      job: null,
      workflow: null,
      tab: 'video',
    });
  });
});
