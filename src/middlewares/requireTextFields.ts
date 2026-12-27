import { NextFunction, Request, Response } from 'express';

// Champs envoyés comme textes par toutes les versions de l'app. Les autres (weight, rest, note,
// performances...) ne servent jamais de filtre et sont convertis par Mongoose.
const TEXT_FIELDS = [
  'email',
  'username',
  'password',
  'newPassword',
  'token',
  'userToken',
  'user',
  'newSound',
  'workoutID',
  'exerciseID',
  'workout',
  'name',
  'newWorkoutName',
  'newIcon',
  'image',
  'objectif',
  'date',
];

// null compte comme absent : chaque route répond alors « Missing or empty fields ».
const isTextOrAbsent = (value: unknown) => value == null || typeof value === 'string';

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

function isValidBody(body: unknown): boolean {
  if (!isObject(body)) return false;
  if (!TEXT_FIELDS.every((field) => isTextOrAbsent(body[field]))) return false;

  const { exerciseToAdd } = body;
  return (
    exerciseToAdd == null || (isObject(exerciseToAdd) && isTextOrAbsent(exerciseToAdd.exercise))
  );
}

/**
 * Refuse un objet là où un texte est attendu. Sans ce contrôle, `{ "$ne": null }` à la place
 * d'un token serait exécuté par Mongo et sélectionnerait le compte d'un autre utilisateur.
 */
export function requireTextFields(req: Request, res: Response, next: NextFunction): void {
  if (!isValidBody(req.body ?? {})) {
    res.json({ result: false, error: 'Invalid field' });
    return;
  }
  next();
}
