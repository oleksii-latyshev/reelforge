import type { FrameCritique, FrameVerdict } from '../../services/critique-schemas';

const LIKELY = 0.5;

export function frameNotes({ frames }: FrameCritique): string[] {
  return frames
    .filter(({ passed, round }) => !passed || round > 1)
    .map((frame) => {
      const kept = frame.round > 1 ? ` Kept drawing ${frame.round}.` : '';
      return `Scene ${frame.scene}: ${frame.passed ? 'passes' : faultsOf(frame)}.${kept}`;
    });
}

function faultsOf(frame: FrameVerdict): string {
  const faults = [
    frame.broken_anatomy > LIKELY ? 'the body looks wrong' : null,
    frame.misses_prompt > LIKELY ? 'the image prompt is not shown' : null,
    (frame.other_character ?? 0) > LIKELY ? 'the character looks different' : null,
  ];
  return faults.filter((fault) => fault !== null).join(', ');
}
