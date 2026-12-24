import { Schema } from 'effect';
import type { JobModel, JobSummary, SceneModel, StepModel } from '../bindings/openapi';
import { bindingSchema } from './binding-schema';

const JobStatusSchema = bindingSchema<JobModel['status']>()(
  Schema.Literals(['queued', 'running', 'waiting', 'done', 'failed']),
);

export const StepSchema = bindingSchema<StepModel>()(
  Schema.Struct({
    name: Schema.String,
    status: Schema.Literals(['pending', 'running', 'waiting', 'done', 'failed', 'skipped']),
    scenes_done: Schema.Number,
    scenes_total: Schema.NullOr(Schema.Number),
    seconds: Schema.NullOr(Schema.Number),
    peak_memory_mb: Schema.NullOr(Schema.Number),
    error: Schema.NullOr(Schema.String),
    round: Schema.optionalKey(Schema.NullOr(Schema.Number)),
  }),
);

export const SceneSchema = bindingSchema<SceneModel>()(
  Schema.Struct({
    number: Schema.Number.check(Schema.isGreaterThan(0)),
    narration: Schema.String,
    image_prompt: Schema.String,
    keyframe: Schema.NullOr(Schema.String),
    keyframe_version: Schema.NullOr(Schema.Number),
  }),
);

export const JobStateSchema = bindingSchema<Pick<JobModel, 'status' | 'video'>>()(
  Schema.Struct({ status: JobStatusSchema, video: Schema.NullOr(Schema.String) }),
);

export const JobSchema = bindingSchema<JobModel>()(
  Schema.Struct({
    id: Schema.String,
    topic: Schema.String,
    status: JobStatusSchema,
    steps: Schema.Array(StepSchema),
    scenes: Schema.Array(SceneSchema),
    video: Schema.NullOr(Schema.String),
  }),
);

export const JobSummarySchema = bindingSchema<JobSummary>()(
  Schema.Struct({
    id: Schema.String,
    topic: Schema.String,
    status: JobStatusSchema,
    video: Schema.NullOr(Schema.String),
    created_at: Schema.String,
  }),
);
