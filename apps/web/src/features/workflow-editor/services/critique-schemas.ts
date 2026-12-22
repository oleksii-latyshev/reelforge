import { Schema } from 'effect';

export const AnswerSchema = Schema.Struct({
  score: Schema.Number,
  weakest_scene: Schema.Number,
  notes: Schema.String,
  pass_score: Schema.Number,
  passed: Schema.Boolean,
});

export const LoopResultSchema = Schema.Struct({
  max_rounds: Schema.Number,
  scores: Schema.Array(Schema.Number),
  ended: Schema.NullOr(Schema.Literals(['passed', 'limit'])),
  kept: Schema.NullOr(Schema.Number),
});

export type LoopResult = Schema.Schema.Type<typeof LoopResultSchema>;

export type Critique = Schema.Schema.Type<typeof AnswerSchema> & { readonly loop?: LoopResult };
