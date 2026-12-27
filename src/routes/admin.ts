import crypto from 'crypto';
import express, { NextFunction, Request, Response } from 'express';
import { asyncHandler } from '../middlewares/errors';
import { Exercise } from '../models/exercise';
import { createUploadFields, getCloudinaryConfig, getUploadUrl } from '../modules/cloudinary';
import { InputError, parseExerciseInput } from '../modules/exerciseInput';

// Accès vérifié par requireAdmin, appliqué à tout ce routeur dans app.ts.
const router = express.Router();

const OBJECT_ID = /^[0-9a-f]{24}$/i;

router.get('/me', (_req: Request, res: Response) => {
  res.json({ result: true, username: res.locals.adminUsername });
});

// Créer un exercice
router.post(
  '/exercises',
  asyncHandler(async (req, res) => {
    const fields = parseExerciseInput(req.body);
    if (!fields.name || !fields.muscleGroupe) {
      throw new InputError('Le nom et le muscle sont obligatoires');
    }
    const filled = Object.fromEntries(Object.entries(fields).filter(([, value]) => value));
    const exercise = await Exercise.create(filled);
    res.status(201).json({ result: true, exercise });
  }),
);

// Modifier un exercice : seuls les champs envoyés changent, une chaîne vide efface le champ
router.put(
  '/exercises/:id',
  asyncHandler(async (req, res) => {
    const id = req.params.id as string;
    const fields = parseExerciseInput(req.body);
    const entries = Object.entries(fields);
    const toSet = Object.fromEntries(entries.filter(([, value]) => value));
    const toUnset = Object.fromEntries(
      entries.filter(([, value]) => !value).map(([key]) => [key, 1]),
    );

    const exercise = OBJECT_ID.test(id)
      ? await Exercise.findByIdAndUpdate(id, { $set: toSet, $unset: toUnset }, { returnDocument: 'after' })
      : null;
    if (!exercise) {
      res.status(404).json({ result: false, error: 'Exercice introuvable' });
      return;
    }
    res.json({ result: true, exercise });
  }),
);

// Autoriser le navigateur à envoyer une image directement à Cloudinary
router.post('/upload-signature', (_req: Request, res: Response) => {
  const config = getCloudinaryConfig();
  if (!config) throw new InputError('Cloudinary n’est pas configuré sur le serveur', 503);
  res.json({
    result: true,
    uploadUrl: getUploadUrl(config),
    fields: createUploadFields(config, `exercises/${crypto.randomUUID()}`, {
      canOverwrite: false,
    }),
  });
});

router.use((error: unknown, _req: Request, res: Response, next: NextFunction) => {
  if (!(error instanceof InputError)) {
    next(error);
    return;
  }
  res.status(error.status).json({ result: false, error: error.message });
});

export default router;
