import { useAtomSet, useAtomValue } from '@effect/atom-react';
import { useRef } from 'react';
import { actionAtom } from '@/core/workflow-draft';
import { Button } from '@/shared/ui/button';
import { copyAtom, exportAtom, importAtom } from '../../model/atoms';

type Props = { locked: boolean; onImported: () => void };

export function SharingSection({ locked, onImported }: Props) {
  const picker = useRef<HTMLInputElement>(null);
  const { busy } = useAtomValue(actionAtom('dialog'));
  const exportFile = useAtomSet(exportAtom);
  const copy = useAtomSet(copyAtom);
  const importFile = useAtomSet(importAtom);
  return (
    <section className="grid gap-2" aria-labelledby="share-title">
      <h3 id="share-title" className="text-footnote m-0 font-semibold">
        Share
      </h3>
      <div className="flex flex-wrap gap-1">
        <Button onClick={() => exportFile(null)}>Export a file</Button>
        <Button onClick={() => copy(null)}>Copy as JSON</Button>
        <Button disabled={locked || busy} onClick={() => picker.current?.click()}>
          Import a file
        </Button>
        <input
          ref={picker}
          type="file"
          hidden
          accept=".json,application/json"
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = '';
            if (file) importFile({ file, onDone: onImported });
          }}
        />
      </div>
      <p className="text-footnote text-secondary m-0">
        The file has the steps, their models, your instructions, the style and the notes. The topic,
        keys and videos stay here.
      </p>
    </section>
  );
}
