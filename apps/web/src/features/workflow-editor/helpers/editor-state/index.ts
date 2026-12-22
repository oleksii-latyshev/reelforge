import type { Arrow } from '@/core/workflow-draft';

export type EditorState = {
  readonly selected: string | null;
  readonly library: { readonly arrow: Arrow | null; readonly opener: Element | null } | null;
  readonly takeFocus: boolean;
  readonly said: string;
  readonly fitted: number;
  readonly isTopicMissing: boolean;
};

export const NEW_EDITOR: EditorState = {
  selected: null,
  library: null,
  takeFocus: false,
  said: '',
  fitted: 0,
  isTopicMissing: false,
};

export function select(state: EditorState, id: string | null): EditorState {
  if (id === null) return { ...state, selected: null, takeFocus: false };
  return { ...state, selected: id, library: null };
}

export function open(state: EditorState, id: string): EditorState {
  return { ...state, selected: id, library: null, takeFocus: true };
}

export function openLibrary(
  state: EditorState,
  arrow: Arrow | null,
  opener: Element | null,
): EditorState {
  return { ...select(state, null), library: { arrow, opener } };
}

export function closeLibrary(state: EditorState): EditorState {
  return { ...state, library: null };
}

export function askTopic(state: EditorState, topicStep: string): EditorState {
  return { ...open(state, topicStep), isTopicMissing: true };
}

export function takeFocus(state: EditorState, isTaken: boolean): EditorState {
  return { ...state, takeFocus: isTaken };
}

export function say(state: EditorState, said: string): EditorState {
  return { ...state, said };
}

export function showAll(state: EditorState): EditorState {
  return { ...state, fitted: state.fitted + 1 };
}
