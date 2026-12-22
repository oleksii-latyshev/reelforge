import { describe, expect, it } from 'bun:test';
import { defaultWorkflow } from '../../../../../dev/mock-workflow';
import { runDecision } from '.';

const ready = {
  workflow: defaultWorkflow(),
  unready: null,
  problem: null,
  topic: ' Tides ',
  sent: null,
};

describe('runDecision', () => {
  it('sends the trimmed topic and the workflow to send', () => {
    expect(runDecision(ready)).toEqual({ kind: 'send', topic: 'Tides', workflow: null });
  });

  it('opens the step that cannot run before anything else', () => {
    const decision = runDecision({ ...ready, unready: 'voice', topic: '' });
    expect(decision).toEqual({ kind: 'open-step', step: 'voice' });
  });

  it('opens the library on an empty canvas', () => {
    const empty = { ...defaultWorkflow(), nodes: [], edges: [] };
    expect(runDecision({ ...ready, workflow: empty })).toEqual({ kind: 'open-library' });
  });

  it('asks for a missing topic on the topic step', () => {
    expect(runDecision({ ...ready, topic: '  ' })).toEqual({ kind: 'ask-topic', step: 'topic' });
  });

  it('sends nothing while the workflow has a problem', () => {
    expect(runDecision({ ...ready, problem: 'No step assembles.' })).toEqual({ kind: 'blocked' });
  });
});
