import { Schema } from 'effect';
import type { NodeTypeModel, ProviderModel } from '../bindings/openapi';
import { bindingSchema } from './binding-schema';

const PortKindSchema = bindingSchema<NodeTypeModel['inputs'][string]>()(
  Schema.Literals([
    'Topic',
    'Script',
    'Notes',
    'Verdicts',
    'Images',
    'Depth',
    'Audio',
    'Words',
    'Clips',
    'Video',
  ]),
);

const PortsSchema = Schema.Record(Schema.String, PortKindSchema);

const UnknownRecordSchema = Schema.Record(Schema.String, Schema.Unknown);

const ProviderSchema = bindingSchema<ProviderModel>()(
  Schema.Struct({
    id: Schema.String,
    title: Schema.String,
    local: Schema.Boolean,
    key: Schema.NullOr(Schema.String),
    available: Schema.Boolean,
    live: Schema.Boolean,
  }),
);

export const NodeTypeSchema = bindingSchema<NodeTypeModel>()(
  Schema.Struct({
    type: Schema.String,
    title: Schema.String,
    description: Schema.String,
    inputs: PortsSchema,
    outputs: PortsSchema,
    loop_inputs: PortsSchema,
    params: UnknownRecordSchema,
    providers: Schema.Array(ProviderSchema),
    answer: Schema.optionalKey(Schema.NullOr(UnknownRecordSchema)),
  }),
);

const ParamFieldSchema = Schema.Struct({
  default: Schema.optionalKey(Schema.Unknown),
  maxLength: Schema.optionalKey(Schema.Number),
  minimum: Schema.optionalKey(Schema.Number),
  maximum: Schema.optionalKey(Schema.Number),
  prompt: Schema.optionalKey(Schema.String),
});

export const NodeParamsSchema = Schema.Struct({
  properties: Schema.optionalKey(Schema.Record(Schema.String, ParamFieldSchema)),
});
