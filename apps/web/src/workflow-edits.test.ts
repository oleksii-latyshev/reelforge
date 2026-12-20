import { describe, expect, it } from 'vitest';
import { defaultWorkflow, jobWorkflow, nodeTypes } from '../dev/mock-workflow.js';
import { chooseProvider, cloudNote, isChanged, NO_EDITS, withEdits } from './workflow-edits.js';

const eleven = chooseProvider(NO_EDITS, defaultWorkflow(), 'voice', 'elevenlabs');

describe('chooseProvider', () => {
  it('keeps the choice of one step and of several', () => {
    const both = chooseProvider(eleven, defaultWorkflow(), 'keyframes', 'fal-flux');
    expect(both.providers).toEqual({ voice: 'elevenlabs', keyframes: 'fal-flux' });
  });

  it('takes the change back when the workflow’s own model is chosen again', () => {
    expect(chooseProvider(eleven, defaultWorkflow(), 'voice', 'kokoro')).toEqual(NO_EDITS);
  });
});

describe('isChanged', () => {
  it('is true for another model or another topic than the job ran', () => {
    expect(isChanged(NO_EDITS, 'Tides')).toBe(false);
    expect(isChanged(eleven, null)).toBe(true);
    expect(isChanged({ ...NO_EDITS, topic: 'Moons' }, 'Tides')).toBe(true);
    expect(isChanged({ ...NO_EDITS, topic: 'Tides ' }, 'Tides')).toBe(false);
  });

  it('does not count the topic of a new video as a change of the workflow', () => {
    expect(isChanged({ ...NO_EDITS, topic: 'Moons' }, null)).toBe(false);
  });
});

describe('withEdits', () => {
  it('sets the chosen model and the topic and nothing else', () => {
    const edited = withEdits(jobWorkflow('Tides'), { ...eleven, topic: ' Moons ' });
    const before = jobWorkflow('Tides');
    expect(edited.nodes.filter((node, index) => node !== before.nodes[index])).toHaveLength(2);
    expect(edited.nodes[0]?.params).toEqual({ text: 'Moons' });
    expect(edited.nodes.find(({ id }) => id === 'voice')?.params).toEqual({
      provider: 'elevenlabs',
    });
    expect(edited.edges).toEqual(before.edges);
  });
});

describe('cloudNote', () => {
  it('is empty while every step is local and names the steps that are not', () => {
    expect(cloudNote(defaultWorkflow(), nodeTypes)).toBeNull();
    expect(cloudNote(withEdits(defaultWorkflow(), eleven), nodeTypes)).toBe(
      'In the cloud with your key: Voice (ElevenLabs). The rest runs on this Mac.',
    );
  });
});
