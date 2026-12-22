import { describe, expect, it } from 'bun:test';
import { settingLimits } from '.';

describe('settingLimits', () => {
  it('reads the settings a step type has', () => {
    const properties = {
      instructions: { maxLength: 600 },
      pass_score: { minimum: 2, maximum: 9 },
      style: { maxLength: 200, prompt: '{style}' },
    };

    expect(settingLimits({ properties })).toEqual({
      instructions: { maxLength: 600 },
      passScore: { lowest: 2, highest: 9 },
      style: { maxLength: 200, prompt: '{style}' },
    });
  });

  it('has no setting that the type does not declare', () => {
    expect(settingLimits({})).toEqual({
      instructions: undefined,
      passScore: undefined,
      style: undefined,
    });
  });

  it('gives a pass score without bounds the whole scale', () => {
    expect(settingLimits({ properties: { pass_score: {} } }).passScore).toEqual({
      lowest: 1,
      highest: 10,
    });
  });
});
