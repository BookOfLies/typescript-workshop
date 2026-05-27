/**
 * Smooth noise from overlapping sinusoids — polynomial combination.
 * Returns value in [−1, 1].
 */
export function smoothNoise(tick: number, seed: number): number {
  const t = tick * 0.1 + seed * 100;
  return (
    0.50 * Math.sin(t * 1.00) +
    0.25 * Math.sin(t * 2.31 + 1.3) +
    0.15 * Math.sin(t * 5.17 + 2.7) +
    0.10 * Math.sin(t * 11.4 + 0.9)
  );
}

/** Exponential smoothing toward target over one timestep. */
export function expDecay(current: number, target: number, rate: number): number {
  return target + (current - target) * Math.exp(-rate);
}

/** Logarithmic approach [0,1] → [0,1].  Equals 1 when x=1. */
export function logApproach(x: number): number {
  const clamped = Math.max(0, Math.min(1, x));
  return Math.log(1 + clamped) / Math.log(2);
}

/** Polynomial rise  x^exp, x clamped to [0,1]. */
export function polyRise(x: number, exp: number): number {
  return Math.pow(Math.max(0, Math.min(1, x)), exp);
}

/** Clamp a value to [min, max]. */
export function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}
