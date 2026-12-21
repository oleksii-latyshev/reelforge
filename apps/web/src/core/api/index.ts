import type { Schema } from 'effect';
import type { DraftSchema } from './schemas/draft';
import type { SavedWorkflowSchema, SavedWorkflowSummarySchema } from './schemas/saved-workflow';

export type { ApiRequest, ApiResponse } from './api';
export { Api } from './api';
export type { ApiFailure } from './errors';
export { ApiDecodeError, ApiError, ApiUnreachable, isApiFailure } from './errors';
export { requestJson, requestUnit } from './request';
export { SavedWorkflowSchema, SavedWorkflowSummarySchema } from './schemas/saved-workflow';

export type Draft = Schema.Schema.Type<typeof DraftSchema>;
export type SavedWorkflow = Schema.Schema.Type<typeof SavedWorkflowSchema>;
export type SavedWorkflowSummary = Schema.Schema.Type<typeof SavedWorkflowSummarySchema>;
