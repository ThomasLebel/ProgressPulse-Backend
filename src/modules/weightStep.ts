export const MAX_WEIGHT_STEP = 50;

/** Pas de charge utilisable, en kg. */
export function isWeightStep(value: unknown): value is number {
  return typeof value === 'number' && value > 0 && value <= MAX_WEIGHT_STEP;
}
