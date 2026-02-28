import express, { Request, Response } from 'express';
import { Exercise } from '../models/exercise';

const router = express.Router();

// Récup tous les exercices
router.get('/', (req: Request, res: Response) => {
  Exercise.find({}).then((data) => {
    res.json({ result: true, data });
  });
});

// Récup les exercices selon groupe musculaire
router.get('/:muscleGroup', (req: Request, res: Response) => {
  const muscleGroup = req.params.muscleGroup;
  Exercise.find({
    muscleGroupe: { $regex: new RegExp(`^${muscleGroup}$`, 'i') },
  }).then((data) => {
    if (data.length === 0) {
      res.json({ result: false, error: 'No exercises found for this muscle group' });
      return;
    } else {
      res.json({ result: true, data });
    }
  });
});

export default router;
