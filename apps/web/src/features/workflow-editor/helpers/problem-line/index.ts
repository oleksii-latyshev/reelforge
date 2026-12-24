import type { ScriptProblem } from '../../services/critique-schemas';

export function problemLine({ scene, text }: ScriptProblem): string {
  return `${scene === null ? 'The script' : `Scene ${scene}`} ${text}.`;
}
