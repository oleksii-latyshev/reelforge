import { describe, expect, it } from 'bun:test';
import recorded from '../../../../../dev/mock-workflow.json' with { type: 'json' };
import { previewPrompt, STYLE_PRESETS } from '.';

const style = recorded.nodes.find(({ type }) => type === 'keyframes')?.params.properties?.style;
function text(own: string) {
  return previewPrompt(style?.prompt ?? '', own)
    .map((part) => (part.open ? `[${part.text}]` : part.text))
    .join('');
}

describe('previewPrompt', () => {
  it('names what the script fills in', () => {
    expect(text('')).toBe(
      '[the character]. [what the scene shows]. [the style of the script], vertical composition.',
    );
  });

  it('puts in a style as the API does', () => {
    expect(text(' ink {scene}. ')).toBe(
      '[the character]. [what the scene shows]. ink {scene}, vertical composition.',
    );
  });
});

it('has presets the API accepts', () => {
  for (const preset of STYLE_PRESETS) {
    expect(preset.style.length).toBeLessThanOrEqual(style?.maxLength ?? 0);
  }
});
