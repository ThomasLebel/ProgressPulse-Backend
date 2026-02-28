import express, { Request, Response } from 'express';
import { Workout } from '../models/workout';

const router = express.Router();

// Affiche tous les programmes pré-définis
router.get('/', (req: Request, res: Response) => {
  Workout.find({}).then((data) => {
    res.json({ result: true, data });
  });
});

// Affiche les programmes selon la difficulté
router.get('/byDifficulty/:byDifficulty', (req: Request, res: Response) => {
  Workout.find({
    difficulty: { $regex: new RegExp(`${req.params.byDifficulty}$`, 'i') },
  })
    .populate('exercices.exercice')
    .then((data) => {
      if (data) {
        res.json({ result: true, data });
      } else {
        res.json({ result: false, error: 'Workout not found' });
      }
    });
});

// Affiche les programmes selon son nom
router.get('/byName/:byName', (req: Request, res: Response) => {
  Workout.find({
    name: { $regex: new RegExp(`${req.params.byName}$`, 'i') },
  }).then((data) => {
    if (data) {
      res.json({ result: true, data });
    } else {
      res.json({ result: false, error: 'Workout not found' });
    }
  });
});

export default router;
