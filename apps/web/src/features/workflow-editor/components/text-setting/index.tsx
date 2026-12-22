import { Field } from '@/shared/ui/field';
import { TextArea } from '@/shared/ui/text-area';

type Props = {
  name: string;
  label: string;
  value: string;
  rows: number;
  maxLength: number | undefined;
  placeholder: string;
  hint: string;
  locked: boolean;
  onParam: (name: string, value: string, key: string) => void;
};

export function TextSetting(props: Props) {
  const { name, label, value, rows, maxLength, placeholder, hint, locked, onParam } = props;
  const id = `setting-${name}`;
  return (
    <Field label={label} controlId={id} hint={hint}>
      <TextArea
        id={id}
        size="sm"
        rows={rows}
        placeholder={placeholder}
        {...(maxLength === undefined ? {} : { maxLength })}
        value={value}
        readOnly={locked}
        aria-describedby={`${id}-hint`}
        onChange={(event) => onParam(name, event.target.value, name)}
      />
    </Field>
  );
}
