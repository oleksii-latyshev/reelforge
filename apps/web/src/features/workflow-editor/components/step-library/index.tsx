import { type FormEvent, useState } from 'react';
import { Footnote } from '@/shared/ui/footnote';
import { RowButton } from '@/shared/ui/row-button';
import { SearchInput } from '@/shared/ui/search-input';
import { enterMatch, type LibraryEntry, searchLibrary } from '../../helpers/library-search';
import { LibraryGroup } from '../library-group';
import { SidePanel } from '../side-panel';
import { StepIcon } from '../step-icon';

type Props<Entry extends LibraryEntry> = {
  types: readonly Entry[];
  between: string | null;
  onAdd: (type: Entry) => void;
  onNote: () => void;
  onClose: () => void;
};

function focusOnOpen(field: HTMLInputElement | null): void {
  field?.focus();
}

export function StepLibrary<Entry extends LibraryEntry>(props: Props<Entry>) {
  const { types, between, onAdd, onNote, onClose } = props;
  const [search, setSearch] = useState('');
  const result = searchLibrary(types, search, between === null);

  function addFirst(event: FormEvent): void {
    event.preventDefault();
    const match = enterMatch(result);
    if (match?.kind === 'step') onAdd(match.type);
    if (match?.kind === 'note') onNote();
  }

  return (
    <SidePanel title={between ? 'Add a step' : 'Add a step or a note'} onClose={onClose}>
      {between && <Footnote>Between {between}.</Footnote>}
      <form onSubmit={addFirst}>
        <SearchInput
          ref={focusOnOpen}
          aria-label="Search steps"
          placeholder="Search"
          value={search}
          onValueChange={setSearch}
        />
      </form>
      <Footnote role="status">
        {result.groups.length === 0 && !result.hasNote && 'No step like this.'}
      </Footnote>
      {result.groups.map((group) => (
        <LibraryGroup key={group.kind} title={group.kind}>
          {group.types.map((type) => (
            <RowButton
              key={type.type}
              icon={<StepIcon type={type.type} />}
              title={type.title}
              note={type.description}
              onClick={() => onAdd(type)}
            />
          ))}
        </LibraryGroup>
      ))}
      {result.hasNote && (
        <LibraryGroup title="Canvas">
          <RowButton
            icon={
              <span
                className="bg-note rounded-badge shadow-hairline size-6 flex-none"
                aria-hidden="true"
              />
            }
            title="Note"
            note="Text on the canvas. It changes nothing in a run."
            onClick={onNote}
          />
        </LibraryGroup>
      )}
    </SidePanel>
  );
}
