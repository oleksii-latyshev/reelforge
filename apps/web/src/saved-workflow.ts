import { useAtomSet } from '@effect/atom-react';
import type { SavedWorkflow as StoredWorkflow } from '@/core/api';
import { addSavedAtom, getSavedAtom, replaceSavedAtom } from '@/features/saved-workflows';
import type { Workflow } from './api.js';

export type SavedWorkflow = { id: string; name: string; updated_at: string; workflow: Workflow };

export function savedOf(stored: StoredWorkflow): SavedWorkflow {
  const { workflow } = stored;
  return {
    id: stored.id,
    name: stored.name,
    updated_at: stored.updated_at,
    workflow: {
      version: workflow.version,
      name: workflow.name,
      nodes: workflow.nodes.map((node) => ({ ...node, params: { ...node.params } })),
      edges: workflow.edges.map((edge) => ({ ...edge, max_rounds: edge.max_rounds ?? null })),
      notes: [...workflow.notes],
    },
  };
}

export type SavedCommands = {
  get: (id: string) => Promise<SavedWorkflow>;
  add: (workflow: Workflow) => Promise<SavedWorkflow>;
  replace: (id: string, workflow: Workflow) => Promise<SavedWorkflow>;
};

export function useSavedCommands(): SavedCommands {
  const get = useAtomSet(getSavedAtom, { mode: 'promise' });
  const add = useAtomSet(addSavedAtom, { mode: 'promise' });
  const replace = useAtomSet(replaceSavedAtom, { mode: 'promise' });
  return {
    get: (id) => get(id).then(savedOf),
    add: (workflow) => add(workflow).then(savedOf),
    replace: (id, workflow) => replace({ savedId: id, draft: workflow }).then(savedOf),
  };
}
