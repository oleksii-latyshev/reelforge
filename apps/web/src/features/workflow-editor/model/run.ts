import { Atom } from 'effect/reactivity';
import { createJobAtom, currentJobAtom } from '@/core/current-job';
import {
  clearEditsAtom,
  loadedAtom,
  newVideoWorkflowAtom,
  problemAtom,
  topicAtom,
  unreadyAtom,
} from '@/core/workflow-draft';
import { askTopic, type EditorState, open, openLibrary } from '../helpers/editor-state';
import { type RunDecision, runDecision } from '../helpers/run-decision';
import { editorAtom } from './editor';

function decide(context: Atom.WriteContext<null>): RunDecision | null {
  const loaded = context.get(loadedAtom);
  if (!loaded) return null;
  const isFollowing = context.get(currentJobAtom).kind === 'job';
  return runDecision({
    workflow: loaded.workflow,
    unready: context.get(unreadyAtom),
    problem: context.get(problemAtom),
    topic: context.get(topicAtom),
    sent: isFollowing ? loaded.workflow : context.get(newVideoWorkflowAtom),
  });
}

function shown(
  state: EditorState,
  decision: Exclude<RunDecision, { kind: 'send' | 'blocked' }>,
  opener: Element | null,
): EditorState {
  switch (decision.kind) {
    case 'open-step':
      return open(state, decision.step);
    case 'open-library':
      return openLibrary(state, null, opener);
    case 'ask-topic':
      return askTopic(state, decision.step);
  }
}

export const runAtom = Atom.writable(
  () => null,
  (context, { canvas, opener }: { readonly canvas: string; readonly opener: Element | null }) => {
    if (context.get(createJobAtom).waiting) return;
    const decision = decide(context);
    if (!decision || decision.kind === 'blocked') return;
    if (decision.kind === 'send') {
      const { topic, workflow } = decision;
      context.set(createJobAtom, {
        topic,
        workflow,
        onCreated: () => context.set(clearEditsAtom, null),
      });
      return;
    }
    const editor = editorAtom(canvas);
    context.set(editor, shown(context.get(editor), decision, opener));
  },
);
