import { describe, expect, it } from 'bun:test';
import { ApiDecodeError, ApiError, ApiUnreachable } from '@/core/api';
import { API_NOT_RUNNING, savedErrorMessage } from './index';

describe('savedErrorMessage', () => {
  it('shows the message the API wrote for a user', () => {
    const failure = new ApiError({
      code: 'workflow_name_taken',
      message: "Another workflow is called 'Night'. Choose another name.",
    });
    expect(savedErrorMessage(failure)).toBe(
      "Another workflow is called 'Night'. Choose another name.",
    );
  });

  it('says the API is not running when it is unreachable', () => {
    expect(savedErrorMessage(new ApiUnreachable({ status: null }))).toBe(API_NOT_RUNNING);
  });

  it('names the status of an error answer it cannot read', () => {
    const message = savedErrorMessage(new ApiDecodeError({ status: 500, cause: 'x' }));
    expect(message).toContain('error 500');
  });

  it('asks for an update when a good answer has the wrong shape', () => {
    const message = savedErrorMessage(new ApiDecodeError({ status: 200, cause: 'x' }));
    expect(message).toContain('Update Reelforge');
  });
});
