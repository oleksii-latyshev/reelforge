import { describe, expect, it } from 'bun:test';
import { STEP_WIDTH } from '@/core/workflow-draft';
import { defaultWorkflow, nodeTypes } from '../../../../../dev/mock-workflow';
import { stepHeight, stepNodes } from './helpers';

describe('stepNodes', () => {
  it('gives React Flow the size ahead, so an update never hides a node to measure it', () => {
    const nodes = stepNodes({
      workflow: defaultWorkflow(),
      types: nodeTypes,
      steps: [],
      critiques: {},
      unused: [],
      selected: null,
      isConnectable: true,
    });

    expect(nodes.length).toBeGreaterThan(0);
    for (const { measured } of nodes) {
      expect(measured).toEqual({ width: STEP_WIDTH, height: stepHeight([]) });
    }
  });
});
