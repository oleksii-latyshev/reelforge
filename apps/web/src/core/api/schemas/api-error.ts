import { Schema } from 'effect';
import type { ApiError, ErrorCode } from '../bindings/openapi';
import { bindingSchema } from './binding-schema';

const ErrorCodeSchema = bindingSchema<ErrorCode>()(
  Schema.Literals(['saved_workflow_not_found', 'workflow_name_taken', 'workflow_not_keepable']),
);

export const API_ERROR_FIELDS = {
  code: ErrorCodeSchema,
  message: Schema.String,
};

export const ApiErrorSchema = bindingSchema<ApiError>()(Schema.Struct(API_ERROR_FIELDS));
