import './step-settings.css';
import type { NodeType, WorkflowNode } from './api.js';
import { previewPrompt, STYLE_PRESETS } from './style-presets.js';

type Props = {
  node: WorkflowNode;
  type: NodeType | undefined;
  locked: boolean;
  onParam: (name: string, value: string | number, key?: string) => void;
};

/** What the step's model is asked for, beyond the choice of the model. */
// What the instructions of each step type are for.
const INSTRUCTIONS: Record<string, { placeholder: string; hint: string } | undefined> = {
  script: {
    placeholder: 'Explain it to a ten-year-old. End with a question.',
    hint: "Added to Reelforge's own rules: English, 6–8 scenes, about 30–45 seconds.",
  },
  agent: {
    placeholder: 'Check that every fact is right. Fail a script without a joke.',
    hint: "Added to Reelforge's own rules for the critic. It always answers with a score and notes.",
  },
};

export function StepSettings(props: Props) {
  const { instructions, style, pass_score: passScore } = props.type?.params.properties ?? {};
  const told = INSTRUCTIONS[props.node.type] ?? INSTRUCTIONS.script;
  return (
    <>
      {instructions && told && (
        <TextSetting
          {...props}
          name="instructions"
          label="Your instructions"
          rows={4}
          maxLength={instructions.maxLength}
          {...told}
        />
      )}
      {passScore && <PassScore {...props} lowest={passScore.minimum ?? 1} />}
      {style && <StyleSetting {...props} maxLength={style.maxLength} prompt={style.prompt} />}
    </>
  );
}

function PassScore({ node, type, locked, onParam, lowest }: Props & { lowest: number }) {
  const highest = type?.params.properties?.pass_score?.maximum ?? 10;
  const value = node.params.pass_score;
  const scores = Array.from({ length: highest - lowest + 1 }, (_, index) => lowest + index);
  return (
    <div className="step-panel-field">
      <label className="subhead" htmlFor="setting-pass-score">
        Pass score
      </label>
      <select
        id="setting-pass-score"
        className="field"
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
      </select>
      <p id="setting-pass-score-hint" className="footnote">
        The script passes at this score or higher.
      </p>
    </div>
  );
}

function StyleSetting(
  props: Props & { maxLength: number | undefined; prompt: string | undefined },
) {
  const { node, locked, onParam, prompt } = props;
  const style = textOf(node, 'style');
  const choices = [{ name: 'From the script', style: '' }, ...STYLE_PRESETS];
  return (
    <div className="setting">
      <TextSetting
        {...props}
        name="style"
        label="Style"
        rows={2}
        placeholder="The script chooses the style"
        hint="The same for every picture. Pick one or write your own."
      />
      <fieldset className="presets" aria-label="Ready styles">
        {choices.map((choice) => (
          <button
            key={choice.name}
            type="button"
            aria-pressed={style.trim() === choice.style}
            disabled={locked}
            onClick={() => onParam('style', choice.style)}
          >
            {choice.name}
          </button>
        ))}
      </fieldset>
      {prompt && (
        <div>
          <div className="setting-caption">Full prompt of a picture</div>
          <p className="prompt-preview">
            {previewPrompt(prompt, style).map(({ text, open }) =>
              open ? <em key={text}>{text}</em> : text,
            )}
          </p>
        </div>
      )}
    </div>
  );
}

type TextProps = Props & {
  name: string;
  label: string;
  rows: number;
  maxLength: number | undefined;
  placeholder: string;
  hint: string;
};

function TextSetting({ node, locked, onParam, name, label, hint, maxLength, ...field }: TextProps) {
  const id = `setting-${name}`;
  return (
    <div className="step-panel-field">
      <label className="subhead" htmlFor={id}>
        {label}
      </label>
      <textarea
        id={id}
        className="field"
        rows={field.rows}
        placeholder={field.placeholder}
        {...(maxLength === undefined ? {} : { maxLength })}
        value={textOf(node, name)}
        readOnly={locked}
        aria-describedby={`${id}-hint`}
        onChange={(event) => onParam(name, event.target.value, name)}
      />
      <p id={`${id}-hint`} className="footnote">
        {hint}
      </p>
    </div>
  );
}

function textOf(node: WorkflowNode, name: string): string {
  const value = node.params[name];
  return typeof value === 'string' ? value : '';
}
