import { describe, expect, it } from 'bun:test';
import { defaultWorkflow, nodeTypes } from '../../../../../dev/mock-workflow';
import { setParam } from '../steps';
import { cloudNote } from '.';

const own = defaultWorkflow();
const cloud = setParam(own, 'voice', 'provider', 'elevenlabs');

describe('cloudNote', () => {
  it('is empty while every step is local and names the steps that are not', () => {
    expect(cloudNote(own, nodeTypes)).toBeNull();
    expect(cloudNote(cloud, nodeTypes)).toBe(
      'In the cloud with your key: Voice (ElevenLabs). The rest runs on this Mac.',
    );
  });
});
