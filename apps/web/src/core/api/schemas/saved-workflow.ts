import { Schema } from 'effect';
import type { SavedWorkflowBody, SavedWorkflowSummaryBody } from '../bindings/openapi';
import { bindingSchema } from './binding-schema';
import { DraftSchema } from './draft';

export const SavedWorkflowSummarySchema = bindingSchema<SavedWorkflowSummaryBody>()(
  Schema.Struct({
    id: Schema.String,
    name: Schema.String,
    updated_at: Schema.String,
  }),
);

export const SavedWorkflowSchema = bindingSchema<SavedWorkflowBody>()(
  Schema.Struct({
    id: Schema.String,
    name: Schema.String,
    updated_at: Schema.String,
    workflow: DraftSchema,
  }),
);
