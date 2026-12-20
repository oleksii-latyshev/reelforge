import { useEffect } from 'react';

/** Command-Z or Control-Z, with Shift to redo; a text field keeps its own undo. */
export function useUndoKeys(onUndo: (() => void) | null, onRedo: (() => void) | null): void {
  useEffect(() => {
    function onKey(event: KeyboardEvent): void {
      const inText =
        event.target instanceof Element &&
        event.target.matches('textarea, input[type="search"], input:not([type])');
      if (inText || event.key.toLowerCase() !== 'z' || !(event.metaKey || event.ctrlKey)) return;
      event.preventDefault();
      if (event.shiftKey) onRedo?.();
      else onUndo?.();
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onUndo, onRedo]);
}
