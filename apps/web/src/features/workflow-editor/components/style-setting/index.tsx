import { ChipGroup } from '@/shared/ui/chip-group';
import { previewPrompt, STYLE_PRESETS } from '../../helpers/prompt-preview';
import { TextSetting } from '../text-setting';

type Props = {
  value: string;
  maxLength: number | undefined;
  prompt: string | undefined;
  locked: boolean;
  onParam: (name: string, value: string, key?: string) => void;
};

const CHOICES = [
  { label: 'From the script', value: '' },
  ...STYLE_PRESETS.map(({ name, style }) => ({ label: name, value: style })),
];

export function StyleSetting({ value, maxLength, prompt, locked, onParam }: Props) {
  return (
    <div className="grid gap-3">
      <TextSetting
        name="style"
        label="Style"
        value={value}
        rows={2}
        maxLength={maxLength}
        placeholder="The script chooses the style"
        hint="The same for every picture. Pick one or write your own."
        locked={locked}
        onParam={onParam}
      />
      <ChipGroup
        label="Ready styles"
        value={value.trim()}
        options={CHOICES}
        disabled={locked}
        onChange={(style) => onParam('style', style)}
      />
      {prompt && (
        <div>
          <div className="text-caption text-secondary">Full prompt of a picture</div>
          <p className="bg-ground rounded-control text-footnote m-0 mt-1 px-3 py-2.5 wrap-anywhere">
            {previewPrompt(prompt, value).map(({ text, open }) =>
              open ? (
                <em key={text} className="text-secondary">
                  {text}
                </em>
              ) : (
                text
              ),
            )}
          </p>
        </div>
      )}
    </div>
  );
}
