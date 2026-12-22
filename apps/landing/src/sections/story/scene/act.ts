import type { View } from './camera';
import type { State } from './messages';

export type SceneAct = {
  layout: (view: View) => void;
  draw: (state: State, now: number) => void;
};
