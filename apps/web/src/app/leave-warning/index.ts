import { useAtomValue } from '@effect/atom-react';
import { useEffect } from 'react';
import { dirtyAtom, touchedAtom } from '@/core/workflow-draft';

export function useLeaveWarning(): void {
  const isDirty = useAtomValue(dirtyAtom);
  const isTouched = useAtomValue(touchedAtom);
  const isOn = isDirty && isTouched;
  useEffect(() => {
    if (!isOn) return;
    function warn(event: BeforeUnloadEvent) {
      return event.preventDefault();
    }
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [isOn]);
}
