import { Toggle } from '@base-ui/react/toggle';

type Props = {
  label: string;
  value: string;
  options: readonly { value: string; label: string }[];
  disabled: boolean;
  onChange: (value: string) => void;
};

export function ChipGroup({ label, value, options, disabled, onChange }: Props) {
  return (
    <fieldset className="m-0 flex min-w-0 flex-wrap gap-2 border-0 p-0" aria-label={label}>
      {options.map((option) => (
        <Toggle
          key={option.value}
          className="border-separator bg-surface text-footnote focus-visible:outline-action/50 aria-pressed:border-action aria-pressed:inset-ring-action aria-pressed:text-link box-border min-h-8 cursor-pointer rounded-full border px-3 font-sans text-inherit focus-visible:outline-3 disabled:cursor-default aria-pressed:inset-ring-1"
          pressed={option.value === value}
          disabled={disabled}
          onPressedChange={() => onChange(option.value)}
        >
          {option.label}
        </Toggle>
      ))}
    </fieldset>
  );
}
