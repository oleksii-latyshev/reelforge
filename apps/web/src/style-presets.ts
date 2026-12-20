// Styles to pick for the keyframes. Pure. Each one was drawn with FLUX.1 schnell on the Mac and looks
// as its name says; pixel art and paper cut-outs did not.

export const STYLE_PRESETS = [
  { name: 'Soft 3D', style: 'soft 3D illustration, warm light' },
  { name: 'Watercolor', style: 'loose watercolor painting, soft washes, visible paper texture' },
  { name: 'Comic', style: 'bold comic book art, thick ink outlines, halftone shading' },
  {
    name: 'Flat',
    style: 'flat vector illustration, simple geometric shapes, solid colors, no outlines',
  },
];

export type PromptPart = {
  text: string;
  /** Written by the script, so not known yet. */
  open: boolean;
};

const FROM_SCRIPT: Record<string, string> = {
  character: 'the character',
  scene: 'what the scene shows',
  style: 'the style of the script',
};

/** The whole prompt of a keyframe: the style as it is, and names for what the script will fill in. */
export function previewPrompt(template: string, style: string): PromptPart[] {
  // As the API joins the parts: trimmed and without a full stop at the end.
  const own = style.trim().replace(/\.+$/, '');
  return template
    .split(/(\{\w+\})/)
    .filter((text) => text !== '')
    .map((text) => {
      const name = /^\{(\w+)\}$/.exec(text)?.[1];
      if (name === undefined) return { text, open: false };
      if (name === 'style' && own) return { text: own, open: false };
      return { text: FROM_SCRIPT[name] ?? name, open: true };
    });
}
