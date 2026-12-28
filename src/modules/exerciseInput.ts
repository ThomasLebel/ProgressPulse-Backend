import { IExercise } from '../types';
import { getCloudinaryConfig, isCloudinaryImageUrl } from './cloudinary';
import { normalizeMovement } from './movement';
import { isWeightStep, MAX_WEIGHT_STEP } from './weightStep';

export const MUSCLE_GROUPS = [
  'Abdominaux',
  'Biceps',
  'Cardio',
  'Dos',
  'Épaules',
  'Fessiers',
  'Ischio',
  'Pectoraux',
  'Quadriceps',
  'Triceps',
];

/** Champs modifiables depuis le back-office, avec leur longueur maximale. */
const MAX_LENGTHS = {
  name: 100,
  muscleGroupe: 30,
  description: 5000,
  imageUrl: 500,
  movement: 60,
} as const;

type EditableField = keyof typeof MAX_LENGTHS;
const EDITABLE_FIELDS = Object.keys(MAX_LENGTHS) as EditableField[];
const REQUIRED_FIELDS: EditableField[] = ['name', 'muscleGroupe'];

export type ExerciseFields = Partial<Pick<IExercise, EditableField>> & {
  weightStep?: number | '';
};

export class InputError extends Error {
  constructor(
    message: string,
    readonly status = 400,
  ) {
    super(message);
  }
}

function parseMovement(text: string): string {
  const movement = normalizeMovement(text);
  if (!movement) throw new InputError('Le groupe doit contenir des lettres ou des chiffres');
  return movement;
}

/** « 2,5 » ou 2.5. Une chaîne vide efface le champ. */
function parseWeightStep(value: unknown): number | '' {
  if (typeof value === 'string' && !value.trim()) return '';
  const step = typeof value === 'string' ? Number(value.trim().replace(',', '.')) : value;
  if (!isWeightStep(step)) {
    throw new InputError(`Le pas de charge doit être entre 0 et ${MAX_WEIGHT_STEP} kg`);
  }
  return step;
}

function checkImageUrl(imageUrl: string): void {
  const config = getCloudinaryConfig();
  if (!config) throw new InputError('Cloudinary n’est pas configuré sur le serveur', 503);
  if (!isCloudinaryImageUrl(imageUrl, config.cloudName)) {
    throw new InputError('L’image doit être un GIF ou un WebP hébergé sur notre compte Cloudinary');
  }
}

/**
 * Lit les champs autorisés et ignore tous les autres.
 * Un champ absent n'est pas retourné, une chaîne vide signifie « effacer ».
 */
export function parseExerciseInput(body: unknown): ExerciseFields {
  const source = (body ?? {}) as Record<string, unknown>;
  const fields: ExerciseFields = {};

  for (const key of EDITABLE_FIELDS) {
    if (!Object.prototype.hasOwnProperty.call(source, key)) continue;
    const value = source[key];
    if (typeof value !== 'string') throw new InputError(`Le champ ${key} doit être un texte`);

    const text = value.trim().normalize('NFC');
    if (text.length > MAX_LENGTHS[key]) {
      throw new InputError(`Le champ ${key} dépasse ${MAX_LENGTHS[key]} caractères`);
    }
    if (!text && REQUIRED_FIELDS.includes(key)) {
      throw new InputError(`Le champ ${key} est obligatoire`);
    }
    fields[key] = text;
  }

  if (fields.muscleGroupe !== undefined && !MUSCLE_GROUPS.includes(fields.muscleGroupe)) {
    throw new InputError('Muscle inconnu');
  }
  if (fields.movement) fields.movement = parseMovement(fields.movement);
  if (fields.imageUrl) checkImageUrl(fields.imageUrl);
  if (source.weightStep !== undefined) fields.weightStep = parseWeightStep(source.weightStep);
  return fields;
}
