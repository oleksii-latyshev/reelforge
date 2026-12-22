import { describe, expect, it } from 'bun:test';
import { defaultWorkflow, nodeTypes } from '../../../../../dev/mock-workflow';
import { deleteStep } from '../steps';
import { disconnect } from '../wiring';
import { missing, problemLine } from '.';

const standard = defaultWorkflow();

describe('problems', () => {
  it('says in words what a step needs', () => {
    expect(problemLine(standard, nodeTypes)).toBeNull();
    const without = deleteStep(deleteStep(standard, 'depth'), 'keyframes');
    expect(missing(without, nodeTypes)).toEqual(new Map([['motion', 'Needs Keyframes and Depth']]));
    expect(problemLine(without, nodeTypes)).toBe('Motion needs Keyframes and Depth.');
    expect(problemLine(deleteStep(standard, 'voice'), nodeTypes)).toBe(
      'Subtitles needs Voice. 2 more to connect.',
    );
    expect(problemLine({ ...standard, nodes: [] }, nodeTypes)).toMatch('no steps');
  });

  it('counts an input freed on its own', () => {
    expect(missing(disconnect(standard, 'depth.images'), nodeTypes).get('depth')).toBe(
      'Needs Keyframes',
    );
  });
});
