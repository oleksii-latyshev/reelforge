import type { SavedWorkflow } from '@/core/api';

type RunAction = (job: () => Promise<void>, done: string) => Promise<boolean>;

export type RowActions = {
  readonly locked: boolean;
  readonly busy: boolean;
  readonly run: RunAction;
  readonly onOpen: (savedId: string) => void;
  readonly onRenamed: (saved: SavedWorkflow) => void;
  readonly onRemoved: (savedId: string) => void;
};
