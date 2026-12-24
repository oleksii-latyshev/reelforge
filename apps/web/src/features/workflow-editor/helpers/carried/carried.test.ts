import { describe, expect, it } from 'bun:test';
import { nodeTypes } from '../../../../../dev/mock-workflow';
import { carried } from '.';

function of(name: string): string | null {
  return carried(nodeTypes.find(({ type }) => type === name));
}

describe('carried', () => {
  it('says in plain words what a step gives', () => {
    expect(['script', 'keyframes', 'depth', 'voice', 'subtitles', 'motion'].map(of)).toEqual([
      'Script',
      'Pictures',
      'Depth map',
      'Speech',
      'Timed text',
      'Clips',
    ]);
  });

  it('says nothing about a step it does not know', () => {
    expect(of('music')).toBeNull();
  });
});
