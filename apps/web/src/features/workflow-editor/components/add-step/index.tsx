import { useAtomSet } from '@effect/atom-react';
import { type Arrow, type LoadedWorkflow, library, stepName } from '@/core/workflow-draft';
import { addNoteAtom, addStepAtom } from '../../model/commands';
import { StepLibrary } from '../step-library';

type Props = {
  canvas: string;
  loaded: LoadedWorkflow;
  arrow: Arrow | null;
  onClose: () => void;
};

export function AddStep({ canvas, loaded, arrow, onClose }: Props) {
  const { workflow, types } = loaded;
  const addStep = useAtomSet(addStepAtom);
  const addNote = useAtomSet(addNoteAtom);

  function nameOf(id: string): string {
    const step = workflow.nodes.find((candidate) => candidate.id === id);
    return step ? stepName(step, types) : id;
  }

  return (
    <StepLibrary
      types={library(workflow, types, arrow)}
      between={arrow && `${nameOf(arrow.source)} and ${nameOf(arrow.target)}`}
      onAdd={(type) => addStep({ canvas, type, arrow })}
      onNote={() => addNote({ canvas })}
      onClose={onClose}
    />
  );
}
