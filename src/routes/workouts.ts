import express, { Request, Response } from 'express';
import { asyncHandler } from '../middlewares/errors';
import { Workout } from '../models/workout';
import { escapeRegExp } from '../modules/escapeRegExp';

const router = express.Router();

// Affiche tous les programmes pré-définis
router.get(
  '/',
  asyncHandler(async (req: Request, res: Response) => {
    const data = await Workout.find({});
    res.json({ result: true, data });
  }),
);

// Affiche les programmes selon la difficulté
router.get(
  '/byDifficulty/:byDifficulty',
  asyncHandler(async (req: Request, res: Response) => {
    const difficulty = escapeRegExp(req.params.byDifficulty as string);
    const data = await Workout.find({
      difficulty: { $regex: new RegExp(`${difficulty}$`, 'i') },
    }).populate('exercices.exercice');
    res.json({ result: true, data });
  }),
);

// Affiche les programmes selon son nom
router.get(
  '/byName/:byName',
  asyncHandler(async (req: Request, res: Response) => {
    const name = escapeRegExp(req.params.byName as string);
    const data = await Workout.find({ name: { $regex: new RegExp(`${name}$`, 'i') } });
    res.json({ result: true, data });
  }),
);

export default router;
