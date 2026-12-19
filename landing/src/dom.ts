/** The element with this id; a missing one is a mistake in index.html. */
export function byId<T extends HTMLElement = HTMLElement>(id: string): T {
  const found = document.getElementById(id);
  if (!found) throw new Error(`index.html has no #${id}`);
  return found as T;
}

export const setText = (element: HTMLElement, text: string) => {
  if (element.textContent !== text) element.textContent = text;
};

/** Browsers may refuse to start media, for example in low-power mode; the poster stays then. */
export const playQuietly = (media: HTMLMediaElement) => {
  media.play().catch((error: unknown) => console.warn('Playback was refused', error));
};
