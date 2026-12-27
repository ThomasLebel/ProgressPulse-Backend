export const MOVEMENT_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/;

/** « Développé couché » devient « developpe-couche ». */
export function normalizeMovement(value: string): string {
  return value
    .toLowerCase()
    .replace(/œ/g, 'oe')
    .replace(/æ/g, 'ae')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}
