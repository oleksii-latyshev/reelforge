// The canvas checks missing inputs and new arrows by itself, at once. The API's answers are in
// workflow-checks.json, written and tested by apps/api/tests/modules/workflows/test_check.py.

import { describe, expect, it } from 'bun:test';
import shared from '../../api/tests/fixtures/workflow-checks.json' with { type: 'json' };
import { check as mockCheck, nodeTypes as types } from '../dev/mock-workflow.js';
import type { Workflow, WorkflowCheck } from './api.js';
import { checkNotes } from './check-notes.js';
import { deleteStep, inputsOf, join, problemLine } from './graph-edits.js';
import { makesVideo } from './workflow-graph.js';

const CASES: { name: string; workflow: Workflow; check: WorkflowCheck; arrows: string[][] }[] =
  shared;

describe.each(CASES)('$name', ({ workflow, check, arrows }) => {
  it('misses the same inputs as in the API', () => {
    const free = workflow.nodes.flatMap(({ id }) =>
      inputsOf(workflow, types, id)
        .filter((input) => input.from === null)
        .map((input) => input.ref),
    );
    const refused = check.problems.flatMap(({ node, port }) => (port ? [`${node}.${port}`] : []));
    expect(free.sort()).toEqual(refused.sort());
    expect(problemLine(workflow, types) === null).toBe(check.problems.length === 0);
  });

  it('gets the same answer from the mock API', () => {
    expect(mockCheck(workflow)).toEqual(check);
  });

  it('draws the arrows the API accepts and no other', () => {
    const ids = workflow.nodes.map(({ id }) => id);
    const drawn = ids.flatMap((source) =>
      ids
        .filter((target) => join(workflow, types, { source, target }) !== null)
        .map((target) => `${source} ${target}`),
    );
    expect(drawn.sort()).toEqual(arrows.map((pair) => pair.join(' ')).sort());
  });
});

describe('makesVideo', () => {
  it('is false once the step that assembles the video is deleted', () => {
    const [standard] = CASES;
    if (!standard) throw new Error('workflow-checks.json has no cases');
    expect(makesVideo(standard.workflow, types)).toBe(true);
    expect(makesVideo(deleteStep(standard.workflow, 'assemble'), types)).toBe(false);
  });
});

describe('checkNotes', () => {
  const [standard, seconds] = CASES;
  if (!standard || !seconds) throw new Error('workflow-checks.json has no cases');
  const notes = (change: Partial<WorkflowCheck>) =>
    checkNotes({ ...standard.check, ...change }, standard.workflow, types);

  it('states the peak of the default workflow without a warning', () => {
    expect(notes({})).toEqual({
      memory: 'Peak memory 10.8 of 11 GB, at Keyframes.',
      overLimit: false,
      unused: null,
    });
  });

  it('warns above the limit', () => {
    const over = notes({ peak: { node: 'keyframes', gb: 16.2 } });
    expect(over.overLimit).toBe(true);
    expect(over.memory).toMatch('Peak memory 16.2 GB at Keyframes, above the 11 GB limit.');
  });

  it('names the steps that were not measured', () => {
    expect(notes({ unmeasured: ['voice', 'motion'] }).memory).toBe(
      'Peak memory 10.8 of 11 GB, at Keyframes. Not measured: Voice, Motion.',
    );
    expect(notes({ peak: null, unmeasured: ['voice'] }).memory).toBe('Not measured: Voice.');
  });

  it('names the steps whose result nothing uses', () => {
    expect(checkNotes(seconds.check, seconds.workflow, types).unused).toMatch(
      'Nothing uses the result of Voice 2 and Keyframes 2,',
    );
  });
});
