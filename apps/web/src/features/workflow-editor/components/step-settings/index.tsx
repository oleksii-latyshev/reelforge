import type { Node, NodeType } from '@/core/api';
import { settingLimits } from '../../helpers/setting-limits';
import { PassScoreSetting } from '../pass-score-setting';
import { StyleSetting } from '../style-setting';
import { TextSetting } from '../text-setting';

type Props = {
  node: Pick<Node, 'type' | 'params'>;
  type: Pick<NodeType, 'params'> | undefined;
  locked: boolean;
  onParam: (name: string, value: string | number, key?: string) => void;
};

const SCRIPT_INSTRUCTIONS = {
  placeholder: 'Explain it to a ten-year-old. End with a question.',
  hint: "Added to Reelforge's own rules: English, 6–8 scenes, about 30–45 seconds.",
};

const CRITIC_INSTRUCTIONS = {
  placeholder: 'Check that every fact is right. Fail a script without a joke.',
  hint: "Added to Reelforge's own rules for the critic. It always answers with a score and notes.",
};

export function StepSettings({ node, type, locked, onParam }: Props) {
  const { instructions, passScore, style } = settingLimits(type?.params ?? {});
  const told = node.type === 'agent' ? CRITIC_INSTRUCTIONS : SCRIPT_INSTRUCTIONS;
  return (
    <>
      {instructions && (
        <TextSetting
          name="instructions"
          label="Your instructions"
          rows={4}
          value={textOf(node.params.instructions)}
          maxLength={instructions.maxLength}
          locked={locked}
          onParam={onParam}
          {...told}
        />
      )}
      {passScore && (
        <PassScoreSetting
          value={node.params.pass_score}
          {...passScore}
          locked={locked}
          onParam={onParam}
        />
      )}
      {style && (
        <StyleSetting
          value={textOf(node.params.style)}
          {...style}
          locked={locked}
          onParam={onParam}
        />
      )}
    </>
  );
}

function textOf(value: unknown): string {
  return typeof value === 'string' ? value : '';
}
