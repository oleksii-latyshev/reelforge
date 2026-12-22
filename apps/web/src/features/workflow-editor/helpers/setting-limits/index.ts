import type { NodeType } from '@/core/api';

const LOWEST_PASS_SCORE = 1;
const HIGHEST_PASS_SCORE = 10;

export function settingLimits(params: NodeType['params']) {
  const { instructions, style, pass_score: passScore } = params.properties ?? {};
  return {
    instructions: instructions && { maxLength: instructions.maxLength },
    passScore: passScore && {
      lowest: passScore.minimum ?? LOWEST_PASS_SCORE,
      highest: passScore.maximum ?? HIGHEST_PASS_SCORE,
    },
    style: style && { maxLength: style.maxLength, prompt: style.prompt },
  };
}
