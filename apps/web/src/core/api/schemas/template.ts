import { Schema } from 'effect';
import type { TemplateModel } from '../bindings/openapi';
import { bindingSchema } from './binding-schema';
import { DraftSchema } from './draft';

export const TemplateSchema = bindingSchema<TemplateModel>()(
  Schema.Struct({ id: Schema.String, workflow: DraftSchema }),
);
