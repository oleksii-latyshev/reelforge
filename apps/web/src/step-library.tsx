import { type FormEvent, useEffect, useRef, useState } from 'react';
import './step-library.css';
import './step-panel.css';
import type { NodeType } from './api.js';
import { byKind, StepIcon, toneOf } from './step-look.js';

type Props = {
  /** The steps that can be added here. */
  types: NodeType[];
  /** The steps at both ends of the arrow the new one goes on, or null. */
  between: string | null;
  onAdd: (type: NodeType) => void;
  onClose: () => void;
};

export function StepLibrary({ types, between, onAdd, onClose }: Props) {
  const [search, setSearch] = useState('');
  const field = useRef<HTMLInputElement>(null);
  const words = search.trim().toLowerCase();
  const found = types.filter(({ title, description }) =>
    `${title} ${description}`.toLowerCase().includes(words),
  );
  const groups = byKind(found);

  useEffect(() => field.current?.focus(), []);

  function addFirst(event: FormEvent): void {
    event.preventDefault();
    const first = groups[0]?.types[0];
    if (words && first) onAdd(first);
  }

  return (
    <section
      className="step-panel"
      aria-labelledby="library-title"
      onKeyDown={(event) => {
        if (event.key === 'Escape') onClose();
      }}
    >
      <div className="step-panel-head">
        <h3 id="library-title" className="title">
          Add a step
        </h3>
        <button type="button" className="step-panel-close" aria-label="Close" onClick={onClose}>
          ×
        </button>
      </div>
      {between && <p className="footnote">Between {between}.</p>}
      <form onSubmit={addFirst}>
        <input
          ref={field}
          className="field library-search"
          type="search"
          aria-label="Search steps"
          placeholder="Search"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
      </form>
      <p className="footnote" role="status">
        {found.length === 0 && 'No step like this.'}
      </p>
      {groups.map((group) => (
        <div key={group.kind} className="library-group">
          <h4 className="subhead">{group.kind}</h4>
          {group.types.map((type) => (
            <button
              key={type.type}
              type="button"
              className="library-step"
              data-tone={toneOf(type.type)}
              onClick={() => onAdd(type)}
            >
              <StepIcon type={type.type} />
              <span>
                {type.title}
                <span className="choice-note">{type.description}</span>
              </span>
            </button>
          ))}
        </div>
      ))}
    </section>
  );
}
