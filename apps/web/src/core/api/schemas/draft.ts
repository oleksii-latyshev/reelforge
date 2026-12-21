import { Schema } from 'effect';
import type { Draft, Edge, Node, Note, Position } from '../bindings/openapi';
import { bindingSchema } from './binding-schema';

const PositionSchema = bindingSchema<Position>()(
  Schema.Struct({ x: Schema.Number, y: Schema.Number }),
);

const NodeSchema = bindingSchema<Node>()(
  Schema.Struct({
    id: Schema.String,
    type: Schema.String,
    params: Schema.Record(Schema.String, Schema.Unknown),
    position: PositionSchema,
  }),
);

const EdgeSchema = bindingSchema<Edge>()(
  Schema.Struct({
    from: Schema.String,
    to: Schema.String,
    max_rounds: Schema.optionalKey(Schema.NullOr(Schema.Number)),
  }),
);

const NoteSchema = bindingSchema<Note>()(
  Schema.Struct({ id: Schema.String, text: Schema.String, position: PositionSchema }),
);

export const DraftSchema = bindingSchema<Draft>()(
  Schema.Struct({
    version: Schema.Number,
    name: Schema.String,
    nodes: Schema.Array(NodeSchema),
    edges: Schema.Array(EdgeSchema),
    notes: Schema.Array(NoteSchema),
  }),
);
