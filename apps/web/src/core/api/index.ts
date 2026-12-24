import type { Schema } from 'effect';
import type { DraftSchema } from './schemas/draft';
import type { JobSchema, JobSummarySchema, SceneSchema, StepSchema } from './schemas/job';
import type { NodeParamsSchema, NodeTypeSchema } from './schemas/node-type';
import type { SavedWorkflowSchema, SavedWorkflowSummarySchema } from './schemas/saved-workflow';
import type { WorkflowCheckSchema } from './schemas/workflow-check';

export type { ApiRequest, ApiResponse } from './api';
export { Api } from './api';
export { apiErrorMessage } from './error-message';
export type { ApiFailure } from './errors';
export { ApiDecodeError, ApiUnreachable, isApiFailure } from './errors';
export { fileUrl, keyframeUrl } from './job-files';
export { isFinal } from './job-status';
export { requestJson, requestUnit } from './request';
export { DraftSchema } from './schemas/draft';
export {
  JobSchema,
  JobStateSchema,
  JobSummarySchema,
  SceneSchema,
  StepSchema,
} from './schemas/job';
export { NodeParamsSchema, NodeTypeSchema } from './schemas/node-type';
export { SavedWorkflowSchema, SavedWorkflowSummarySchema } from './schemas/saved-workflow';
export { TemplateSchema } from './schemas/template';
export { WorkflowCheckSchema } from './schemas/workflow-check';

export type Draft = Schema.Schema.Type<typeof DraftSchema>;
export type SavedWorkflow = Schema.Schema.Type<typeof SavedWorkflowSchema>;
export type SavedWorkflowSummary = Schema.Schema.Type<typeof SavedWorkflowSummarySchema>;
export type Job = Schema.Schema.Type<typeof JobSchema>;
export type JobStatus = Job['status'];
export type JobSummary = Schema.Schema.Type<typeof JobSummarySchema>;
export type Step = Schema.Schema.Type<typeof StepSchema>;
export type StepStatus = Step['status'];
export type Scene = Schema.Schema.Type<typeof SceneSchema>;
export type Node = Draft['nodes'][number];
type PortKinds = Readonly<Record<string, string>>;
export type NodeType = Omit<
  Schema.Schema.Type<typeof NodeTypeSchema>,
  'params' | 'inputs' | 'outputs' | 'loop_inputs'
> & {
  readonly inputs: PortKinds;
  readonly outputs: PortKinds;
  readonly loop_inputs: PortKinds;
  readonly params: Schema.Schema.Type<typeof NodeParamsSchema>;
};
export type WorkflowCheck = Schema.Schema.Type<typeof WorkflowCheckSchema>;
