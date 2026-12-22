export type StepKey = {
  readonly key: string;
  readonly metaKey: boolean;
  readonly ctrlKey: boolean;
  readonly altKey: boolean;
};

export type StepCommand =
  | { readonly kind: 'remove' }
  | { readonly kind: 'move'; readonly by: { readonly x: number; readonly y: number } };

const MOVES: Record<string, { x: number; y: number }> = {
  ArrowLeft: { x: -20, y: 0 },
  ArrowRight: { x: 20, y: 0 },
  ArrowUp: { x: 0, y: -20 },
  ArrowDown: { x: 0, y: 20 },
};

export function stepCommand({ key, metaKey, ctrlKey, altKey }: StepKey): StepCommand | null {
  if (metaKey || ctrlKey || altKey) return null;
  if (key === 'Delete' || key === 'Backspace') return { kind: 'remove' };
  const by = MOVES[key];
  return by ? { kind: 'move', by } : null;
}

export function opensStep({ key }: StepKey): boolean {
  return key === 'Enter' || key === ' ';
}
