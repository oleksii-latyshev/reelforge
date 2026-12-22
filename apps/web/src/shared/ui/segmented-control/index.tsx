import { Toggle } from '@base-ui/react/toggle';

type Props<Value extends string> = {
  label: string;
  value: Value;
  options: readonly { value: Value; label: string }[];
  onChange: (value: Value) => void;
};

export function SegmentedControl<Value extends string>(props: Props<Value>) {
  const { label, value, options, onChange } = props;
  return (
    <fieldset className="rounded-control bg-fill m-0 flex border-0 p-0.75" aria-label={label}>
      {options.map((option) => (
        <Toggle
          key={option.value}
          className="rounded-segment text-callout text-label focus-visible:outline-action/50 aria-pressed:bg-surface aria-pressed:shadow-segment min-h-9 cursor-pointer border-0 bg-transparent px-4 font-sans focus-visible:outline-3 aria-pressed:font-semibold"
          pressed={option.value === value}
          onPressedChange={() => onChange(option.value)}
        >
          {option.label}
        </Toggle>
      ))}
    </fieldset>
  );
}
