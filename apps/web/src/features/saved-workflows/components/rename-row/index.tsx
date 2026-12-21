import { type FormEvent, useState } from 'react';
import { Button } from '@/shared/ui/button';
import { TextInput } from '@/shared/ui/text-input';

type Props = {
  name: string;
  busy: boolean;
  onCancel: () => void;
  onRename: (name: string) => void;
};

export function RenameRow({ name, busy, onCancel, onRename }: Props) {
  const [next, setNext] = useState(name);

  function submit(event: FormEvent): void {
    event.preventDefault();
    if (next.trim()) onRename(next.trim());
  }

  return (
    <li className="not-last:border-separator box-border flex min-h-14 items-center px-3 py-2.5 not-last:border-b">
      <form className="flex flex-1 flex-wrap gap-2" onSubmit={submit}>
        <TextInput
          aria-label={`New name for ${name}`}
          maxLength={100}
          required
          autoFocus
          value={next}
          onChange={(event) => setNext(event.target.value)}
        />
        <Button type="submit" disabled={busy}>
          Rename
        </Button>
        <Button onClick={onCancel}>Cancel</Button>
      </form>
    </li>
  );
}
