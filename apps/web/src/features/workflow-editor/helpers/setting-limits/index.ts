const LOWEST_PASS_SCORE = 1;
const HIGHEST_PASS_SCORE = 10;

export function settingLimits(params: Readonly<Record<string, unknown>>) {
  const properties = isRecord(params.properties) ? params.properties : {};
  const { instructions, style, pass_score: passScore } = properties;
  return {
    instructions: isRecord(instructions)
      ? { maxLength: numberOf(instructions.maxLength) }
      : undefined,
    passScore: isRecord(passScore)
      ? {
          lowest: numberOf(passScore.minimum) ?? LOWEST_PASS_SCORE,
          highest: numberOf(passScore.maximum) ?? HIGHEST_PASS_SCORE,
        }
      : undefined,
    style: isRecord(style)
      ? {
          maxLength: numberOf(style.maxLength),
          prompt: typeof style.prompt === 'string' ? style.prompt : undefined,
        }
      : undefined,
  };
}

function isRecord(value: unknown): value is Readonly<Record<string, unknown>> {
  return typeof value === 'object' && value !== null;
}

function numberOf(value: unknown): number | undefined {
  return typeof value === 'number' ? value : undefined;
}
