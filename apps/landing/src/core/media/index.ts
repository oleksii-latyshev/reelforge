export type Silence = () => void;

export type SoundFocus = ReturnType<typeof createSoundFocus>;

export function createSoundFocus() {
  const players: Silence[] = [];
  function silenceOthers(keep?: Silence) {
    for (const silence of players) if (silence !== keep) silence();
  }
  return {
    join(silence: Silence) {
      players.push(silence);
      return () => silenceOthers(silence);
    },
    silenceAll: () => silenceOthers(),
  };
}

export function playQuietly(media: HTMLMediaElement) {
  media.play().catch((error: unknown) => console.warn('Playback was refused', error));
}
