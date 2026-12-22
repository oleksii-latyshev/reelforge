import { useEffect } from 'react';

type Props = { onUndo: (() => void) | null; onRedo: (() => void) | null };

const KEEPS_ITS_OWN_UNDO = 'textarea, input[type="search"], input:not([type])';

export function UndoKeys({ onUndo, onRedo }: Props) {
  useEffect(() => {
    function onKey(event: KeyboardEvent): void {
      const inText = event.target instanceof Element && event.target.matches(KEEPS_ITS_OWN_UNDO);
      if (inText || event.key.toLowerCase() !== 'z' || !(event.metaKey || event.ctrlKey)) return;
      event.preventDefault();
      if (event.shiftKey) onRedo?.();
      else onUndo?.();
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onUndo, onRedo]);
  return null;
}
