import type { NodeType } from '@/core/workflow-draft';

const WORDS: Readonly<Record<string, string | undefined>> = {
  Images: 'Pictures',
  Depth: 'Depth map',
  Audio: 'Speech',
  Words: 'Timed text',
};

export function carried(type: NodeType | undefined): string | null {
  const kind = Object.values(type?.outputs ?? {})[0];
  return kind === undefined ? null : (WORDS[kind] ?? kind);
}
