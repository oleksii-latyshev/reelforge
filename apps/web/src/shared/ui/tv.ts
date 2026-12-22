import { createTV } from 'tailwind-variants/config';

export const tv = createTV({
  twMergeConfig: {
    override: { conflictingClassGroups: { 'font-size': [] } },
    extend: {
      classGroups: {
        'font-size': [{ text: ['caption', 'footnote', 'callout', 'body', 'title', 'large-title'] }],
        rounded: [{ rounded: ['badge', 'small', 'segment', 'control', 'list', 'card'] }],
        shadow: [{ shadow: ['card', 'segment', 'hairline', 'sheet'] }],
      },
    },
  },
});
