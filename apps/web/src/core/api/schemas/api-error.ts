import { Schema } from 'effect';
import type { ApiError, ErrorCode } from '../bindings/openapi';
import { bindingSchema } from './binding-schema';

const ErrorCodeSchema = bindingSchema<ErrorCode>()(
  Schema.Literals([
    'saved_workflow_not_found',
    'workflow_name_taken',
    'workflow_not_keepable',
    'request_not_valid',
    'job_not_found',
    'job_workflow_not_valid',
    'job_workflow_unavailable',
    'elevenlabs_key_missing',
    'job_not_retryable',
    'job_not_awaiting_review',
    'job_still_running',
    'job_has_no_script',
    'job_script_unavailable',
    'job_metrics_unavailable',
    'scene_not_found',
    'step_not_found',
    'job_file_not_found',
    'workflow_file_too_large',
    'workflow_file_not_valid',
  ]),
);

export const API_ERROR_FIELDS = {
  code: ErrorCodeSchema,
  message: Schema.String,
};

export const ApiErrorSchema = bindingSchema<ApiError>()(Schema.Struct(API_ERROR_FIELDS));
