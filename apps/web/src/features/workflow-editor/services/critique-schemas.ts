import { Schema } from 'effect';

export const AnswerSchema = Schema.Struct({
  score: Schema.Number,
  weakest_scene: Schema.Number,
  problems: Schema.optional(
    Schema.Array(Schema.Struct({ scene: Schema.NullOr(Schema.Number), text: Schema.String })),
  ),
  notes: Schema.String,
  pass_score: Schema.Number,
  passed: Schema.Boolean,
});

export const FrameAnswerSchema = Schema.Struct({
  frames: Schema.Array(
    Schema.Struct({
      scene: Schema.Number,
      round: Schema.Number,
      broken_anatomy: Schema.Number,
      misses_prompt: Schema.Number,
      other_character: Schema.NullOr(Schema.Number),
      passed: Schema.Boolean,
    }),
  ),
  passed: Schema.Boolean,
});

export const LoopResultSchema = Schema.Struct({
  max_rounds: Schema.Number,
  scores: Schema.Array(Schema.Number),
  ended: Schema.NullOr(Schema.Literals(['passed', 'limit'])),
  kept: Schema.NullOr(Schema.Number),
});

export type LoopResult = Schema.Schema.Type<typeof LoopResultSchema>;

export type ScriptCritique = Schema.Schema.Type<typeof AnswerSchema> & {
  readonly loop?: LoopResult;
};

export type ScriptProblem = NonNullable<ScriptCritique['problems']>[number];

export type FrameCritique = Schema.Schema.Type<typeof FrameAnswerSchema>;

export type FrameVerdict = FrameCritique['frames'][number];

export type Critique = ScriptCritique | FrameCritique;
