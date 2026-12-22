import { describe, expect, it } from 'bun:test';
import { addNote, setParam, writeNote } from '@/core/workflow-draft';
import { defaultWorkflow, jobWorkflow } from '../../../../../dev/mock-workflow';
import { fileName, toFile } from '.';

const own = defaultWorkflow();
const noted = addNote(own).workflow;

describe('a file', () => {
  it('has the settings and notes but not the topic', () => {
    const asked = setParam(
      jobWorkflow('My secret topic', noted),
      'script',
      'instructions',
      'Rhyme',
    );
    const file = toFile(writeNote(asked, 'note-1', 'Slow'));
    expect(file).toContain('Rhyme');
    expect(file).toContain('Slow');
    expect(file).not.toContain('My secret topic');
    expect(Object.keys(JSON.parse(file))).toEqual(['version', 'name', 'nodes', 'edges', 'notes']);
  });

  it('is named after the workflow without characters a file system refuses', () => {
    expect(fileName({ ...own, name: '../Night: reel!' })).toBe('night-reel.workflow.json');
    expect(fileName({ ...own, name: 'Ніч' })).toBe('ніч.workflow.json');
    expect(fileName({ ...own, name: '…' })).toBe('reelforge.workflow.json');
  });
});
