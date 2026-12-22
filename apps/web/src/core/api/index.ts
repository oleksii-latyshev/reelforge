import type { Schema } from 'effect';
import type { DraftSchema } from './schemas/draft';
import type { JobSchema, SceneSchema, StepSchema } from './schemas/job';
import type { SavedWorkflowSchema, SavedWorkflowSummarySchema } from './schemas/saved-workflow';

export type { ApiRequest, ApiResponse } from './api';
export { Api } from './api';
export type { Node, NodeTypeModel as NodeType } from './bindings/openapi';
export { API_NOT_RUNNING, apiErrorMessage } from './error-message';
export type { ApiFailure } from './errors';
export { ApiDecodeError, ApiUnreachable, isApiFailure } from './errors';
export { fileUrl, keyframeUrl } from './job-files';
export { isFinal } from './job-status';
export { requestJson, requestUnit } from './request';
export { JobSchema, JobStateSchema, SceneSchema, StepSchema } from './schemas/job';
export { SavedWorkflowSchema, SavedWorkflowSummarySchema } from './schemas/saved-workflow';

export type Draft = Schema.Schema.Type<typeof DraftSchema>;
export type SavedWorkflow = Schema.Schema.Type<typeof SavedWorkflowSchema>;
export type SavedWorkflowSummary = Schema.Schema.Type<typeof SavedWorkflowSummarySchema>;
export type Job = Schema.Schema.Type<typeof JobSchema>;
export type JobStatus = Job['status'];
export type Step = Schema.Schema.Type<typeof StepSchema>;
export type StepStatus = Step['status'];
export type Scene = Schema.Schema.Type<typeof SceneSchema>;
