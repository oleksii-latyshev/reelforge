import './tab-switch.css';
import type { Tab } from './address.js';

const TABS: { tab: Tab; label: string }[] = [
  { tab: 'video', label: 'Video' },
  { tab: 'workflow', label: 'Workflow' },
];

export function TabSwitch({ tab, onChange }: { tab: Tab; onChange: (tab: Tab) => void }) {
  return (
    <fieldset className="segmented" aria-label="View">
      {TABS.map((option) => (
        <button
          key={option.tab}
          type="button"
          aria-pressed={option.tab === tab}
          onClick={() => onChange(option.tab)}
        >
          {option.label}
        </button>
      ))}
    </fieldset>
  );
}
