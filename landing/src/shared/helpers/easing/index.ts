function clamp(value: number) {
  return Math.min(1, Math.max(0, value));
}

export function mix(a: number, b: number, v: number) {
  return a + (b - a) * v;
}

export function span(t: number, a: number, b: number) {
  return clamp((t - a) / (b - a));
}

export function step(t: number, a: number, b: number) {
  const v = span(t, a, b);
  return v * v * (3 - 2 * v);
}
