import { Field } from '@/shared/ui/field';
import { Select } from '@/shared/ui/select';

type Props = {
  value: unknown;
  lowest: number;
  highest: number;
  locked: boolean;
  onParam: (name: string, value: number) => void;
};

export function PassScoreSetting({ value, lowest, highest, locked, onParam }: Props) {
  const scores = Array.from({ length: highest - lowest + 1 }, (_, index) => lowest + index);
  return (
    <Field
      label="Pass score"
      controlId="setting-pass-score"
      hint="The script passes at this score or higher."
    >
      <Select
        id="setting-pass-score"
        value={typeof value === 'number' ? value : ''}
        disabled={locked}
        aria-describedby="setting-pass-score-hint"
        onChange={(event) => onParam('pass_score', Number(event.target.value))}
      >
        {scores.map((score) => (
          <option key={score} value={score}>
            {score} of {highest}
          </option>
        ))}
      </Select>
    </Field>
  );
}
