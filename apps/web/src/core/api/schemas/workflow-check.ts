import { Schema } from 'effect';
import type { Peak, Problem, WorkflowCheck } from '../bindings/openapi';
import { bindingSchema } from './binding-schema';

const ProblemSchema = bindingSchema<Problem>()(
  Schema.Struct({
    message: Schema.String,
    node: Schema.optionalKey(Schema.NullOr(Schema.String)),
    port: Schema.optionalKey(Schema.NullOr(Schema.String)),
  }),
);

const PeakSchema = bindingSchema<Peak>()(Schema.Struct({ node: Schema.String, gb: Schema.Number }));

export const WorkflowCheckSchema = bindingSchema<WorkflowCheck>()(
  Schema.Struct({
    problems: Schema.Array(ProblemSchema),
    peak: Schema.NullOr(PeakSchema),
    limit_gb: Schema.Number,
    unmeasured: Schema.Array(Schema.String),
    unused: Schema.Array(Schema.String),
  }),
);
