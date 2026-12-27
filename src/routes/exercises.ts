import express, { Request, Response } from 'express';
import { asyncHandler } from '../middlewares/errors';
import { Exercise } from '../models/exercise';
import { escapeRegExp } from '../modules/escapeRegExp';

const router = express.Router();

// Récup tous les exercices
router.get(
  '/',
  asyncHandler(async (req: Request, res: Response) => {
    const data = await Exercise.find({});
    res.json({ result: true, data });
  }),
);

// Récup les exercices selon groupe musculaire
router.get(
  '/:muscleGroup',
  asyncHandler(async (req: Request, res: Response) => {
    const muscleGroup = escapeRegExp(req.params.muscleGroup as string);
    const data = await Exercise.find({
      muscleGroupe: { $regex: new RegExp(`^${muscleGroup}$`, 'i') },
    });
    if (data.length === 0) {
      res.json({ result: false, error: 'No exercises found for this muscle group' });
      return;
    }
    res.json({ result: true, data });
  }),
);

export default router;
