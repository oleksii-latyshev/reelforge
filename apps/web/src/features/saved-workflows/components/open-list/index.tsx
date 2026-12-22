import { useAtomSet, useAtomValue } from '@effect/atom-react';
import {
  actionAtom,
  keptAsBuiltInAtom,
  openBuiltInAtom,
  openSavedAtom,
  openTemplateAtom,
} from '@/core/workflow-draft';
import { Button } from '@/shared/ui/button';
import { templatesAtom } from '../../model/atoms';
import { SavedRows } from '../saved-rows';
import { row } from '../saved-rows/styles';

type Props = { locked: boolean; onOpened: () => void };

export function OpenList({ locked, onOpened }: Props) {
  const isBuiltIn = useAtomValue(keptAsBuiltInAtom);
  const templates = useAtomValue(templatesAtom);
  const { busy } = useAtomValue(actionAtom('dialog'));
  const openBuiltIn = useAtomSet(openBuiltInAtom);
  const openTemplate = useAtomSet(openTemplateAtom);
  const openSaved = useAtomSet(openSavedAtom);
  const styles = row();

  return (
    <section className="grid gap-2" aria-labelledby="saved-title">
      <h3 id="saved-title" className="text-footnote m-0 font-semibold">
        Open
      </h3>
      <ul className="border-separator rounded-list m-0 list-none border p-0">
        <li className={styles.item()}>
          <span className={styles.name()}>
            Explainer reel
            <span className={styles.note()}>{isBuiltIn ? 'Built in, open' : 'Built in'}</span>
          </span>
          <Button
            aria-label="Open Explainer reel"
            disabled={locked || busy}
            onClick={() => {
              openBuiltIn(null);
              onOpened();
            }}
          >
            Open
          </Button>
        </li>
        {templates.map((template) => (
          <li key={template.id} className={styles.item()}>
            <span className={styles.name()}>
              {template.workflow.name}
              <span className={styles.note()}>Built in</span>
            </span>
            <Button
              aria-label={`Open ${template.workflow.name}`}
              disabled={locked || busy}
              onClick={() => {
                openTemplate(template);
                onOpened();
              }}
            >
              Open
            </Button>
          </li>
        ))}
        <SavedRows locked={locked} onOpen={(savedId) => openSaved({ savedId, onDone: onOpened })} />
      </ul>
      {locked && (
        <p className="text-footnote text-secondary m-0">
          Wait until this video is finished to open another workflow.
        </p>
      )}
    </section>
  );
}
