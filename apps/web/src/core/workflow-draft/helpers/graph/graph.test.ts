import { describe, expect, it } from 'bun:test';
import { defaultWorkflow } from '../../../../../dev/mock-workflow';
import type { Workflow } from '../../types';
import { connections } from '.';

function pairs(workflow: Workflow, selected: string | null = null) {
  return connections(workflow, selected).map(({ id }) => id);
}

describe('connections', () => {
  it('leaves out what a longer path implies', () => {
    expect(pairs(defaultWorkflow())).toEqual([
      'topic-script',
      'script-keyframes',
      'keyframes-depth',
      'script-voice',
      'voice-subtitles',
      'depth-motion',
      'voice-motion',
      'motion-assemble',
      'subtitles-assemble',
    ]);
  });

  it('shows every connection of the selected step', () => {
    expect(pairs(defaultWorkflow(), 'assemble')).toEqual(
      expect.arrayContaining(['script-assemble', 'voice-assemble']),
    );
    expect(pairs(defaultWorkflow(), 'script')).toHaveLength(13);
  });

  it('keeps a loop back and does not follow it', () => {
    const workflow = defaultWorkflow();
    const back = { from: 'motion.clips', to: 'keyframes.notes', max_rounds: 3 };
    const looped = { ...workflow, edges: [...workflow.edges, back] };
    expect(pairs(looped)).toEqual([...pairs(workflow), 'motion-keyframes']);
  });
});
