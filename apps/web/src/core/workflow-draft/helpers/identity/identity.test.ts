import { describe, expect, it } from 'bun:test';
import { defaultWorkflow, jobWorkflow } from '../../../../../dev/mock-workflow';
import { addNote } from '../notes';
import { moveStep, setParam } from '../steps';
import { portable, sameFile } from '.';

const own = defaultWorkflow();
const noted = addNote(own).workflow;

describe('sameFile', () => {
  it('ignores the topic and the order the API writes settings in', () => {
    const nodes = own.nodes.map((node) => ({
      ...node,
      params: Object.fromEntries(Object.entries(node.params).reverse()),
    }));
    expect(sameFile({ ...jobWorkflow('Tides'), nodes }, portable(own))).toBe(true);
  });

  it('sees a name, a place, a setting and a note', () => {
    const changed = [
      { ...own, name: 'Other' },
      moveStep(own, 'voice', { x: 1, y: 1 }),
      setParam(own, 'script', 'instructions', 'Rhyme'),
      noted,
    ];
    expect(changed.map((other) => sameFile(own, other))).toEqual([false, false, false, false]);
  });
});
