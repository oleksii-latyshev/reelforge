import { useAtomSet, useAtomValue } from '@effect/atom-react';
import type { Step } from '@/core/api';
import {
  canvasId,
  changeWorkflowAtom,
  connect,
  disconnect,
  findNote,
  type LoadedWorkflow,
  setLoop,
  setParam,
  setTopicAtom,
  topicAtom,
  writeNote,
} from '@/core/workflow-draft';
import { editorAtom } from '../../model/editor';
import type { Critique } from '../../services/critique-schemas';
import { NotePanel } from '../note-panel';
import { StepPanel } from '../step-panel';

type Props = {
  canvas: string;
  loaded: LoadedWorkflow;
  steps: readonly Step[];
  critiques: Readonly<Record<string, Critique>>;
  isRunning: boolean;
  onDelete: (id: string) => void;
  onClose: () => void;
};

export function SelectedPanel(props: Props) {
  const { canvas, loaded, steps, critiques, isRunning, onDelete, onClose } = props;
  const { workflow, types } = loaded;
  const { selected, takeFocus, isTopicMissing } = useAtomValue(editorAtom(canvas));
  const topic = useAtomValue(topicAtom);
  const setTopic = useAtomSet(setTopicAtom);
  const change = useAtomSet(changeWorkflowAtom);
  const locked = isRunning ? 'Wait until this video is finished to change the steps.' : null;
  const note = findNote(workflow, selected);
  const node = workflow.nodes.find((candidate) => candidate.id === selected);

  if (note) {
    return (
      <NotePanel
        note={note}
        locked={locked}
        takeFocus={takeFocus}
        onText={(text) =>
          change({ workflow: writeNote(workflow, note.id, text), key: `note ${note.id}` })
        }
        onDelete={() => onDelete(canvasId(note))}
        onClose={onClose}
      />
    );
  }
  if (!node) return null;
  return (
    <StepPanel
      workflow={workflow}
      types={types}
      node={node}
      step={steps.find((step) => step.name === node.id)}
      critique={critiques[node.id]}
      locked={locked}
      topic={topic}
      topicMissing={isTopicMissing && !topic.trim()}
      takeFocus={takeFocus}
      onTopic={setTopic}
      onParam={(name, value, key) =>
        change({
          workflow: setParam(workflow, node.id, name, value),
          key: key && `${key} ${node.id}`,
        })
      }
      onConnect={(to, from) =>
        change({
          workflow: from ? connect(workflow, { from, to }) : disconnect(workflow, to),
        })
      }
      onLoop={(rounds) => change({ workflow: setLoop(workflow, types, node.id, rounds) })}
      onDelete={() => onDelete(node.id)}
      onClose={onClose}
    />
  );
}
