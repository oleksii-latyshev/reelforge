import { Effect, Schema } from 'effect';
import {
  ApiDecodeError,
  type Draft,
  NodeParamsSchema,
  type NodeType,
  type NodeTypeSchema,
  type SavedWorkflow as StoredWorkflow,
} from '@/core/api';
import type { SavedWorkflow, Workflow } from '../types';

export function toWorkflow(draft: Draft): Workflow {
  return {
    ...draft,
    edges: draft.edges.map((edge) => ({ ...edge, max_rounds: edge.max_rounds ?? null })),
  };
}

export function toSaved(stored: StoredWorkflow): SavedWorkflow {
  return { ...stored, workflow: toWorkflow(stored.workflow) };
}

export function toNodeType(
  answer: Schema.Schema.Type<typeof NodeTypeSchema>,
): Effect.Effect<NodeType, ApiDecodeError> {
  return Schema.decodeUnknownEffect(NodeParamsSchema)(answer.params).pipe(
    Effect.map((params) => ({ ...answer, params })),
    Effect.mapError((cause) => new ApiDecodeError({ status: 200, cause })),
  );
}
