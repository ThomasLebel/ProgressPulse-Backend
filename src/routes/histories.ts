import express, { Request, Response } from 'express';
import { asyncHandler } from '../middlewares/errors';
import { ownedBy, requireUser } from '../middlewares/requireUser';
import { User } from '../models/user';
import { History } from '../models/history';
import { UserWorkout } from '../models/userWorkout';

const router = express.Router();

const OBJECT_ID = /^[0-9a-f]{24}$/i;

/**
 * Enregistre les séances de suite loin de l'objectif, calculées par l'app : { exerciseID: nombre }.
 * Absent dans les anciennes versions. Ce sont des valeurs et non des ajouts : un nouvel essai
 * d'envoi ne compte pas deux fois.
 */
async function saveMissedCounts(ownedWorkout: object, missedCounts: unknown): Promise<void> {
  if (typeof missedCounts !== 'object' || missedCounts === null) return;
  const operations = Object.entries(missedCounts)
    .filter(([id, count]) => OBJECT_ID.test(id) && Number.isInteger(count) && count >= 0)
    .map(([id, count]) => ({
      updateOne: {
        filter: { ...ownedWorkout, 'exercises.exercise': id },
        update: { $set: { 'exercises.$.missedCount': count as number } },
      },
    }));
  if (operations.length > 0) await UserWorkout.bulkWrite(operations);
}

router.post(
  '/addWorkout',
  asyncHandler(async (req: Request, res: Response) => {
    const { date, note, performances, ressenti, user, workout, missedCounts } = req.body as {
      date: string;
      note: number;
      performances: unknown[];
      ressenti: string;
      user: string;
      workout: string;
      missedCounts?: unknown;
    };
    if (!date || !user || !workout) {
      res.json({ result: false, error: 'Missing or empty fields' });
      return;
    }
    const userSelected = await User.findOne({ token: user });
    if (!userSelected) {
      res.json({ result: false, error: 'User not found' });
      return;
    }
    const user_Id = userSelected._id;
    const workoutSelected = await UserWorkout.findOne({ _id: workout });
    if (!workoutSelected) {
      res.json({ result: false, error: 'Workout not found' });
      return;
    }
    const workoutName = workoutSelected.name;

    const historyToAdd = new History({
      user: user_Id,
      performances,
      date,
      note,
      ressenti,
      workoutName,
      workoutID: workout,
    });

    // Avant l'historique : si cette étape échoue, l'app peut renvoyer la séance sans doublon.
    await saveMissedCounts({ _id: workout, user_id: user_Id }, missedCounts);
    await historyToAdd.save();
    const historyAdded = await History.findOne({ _id: historyToAdd._id })
      .populate('performances.exercise')
      .select('-user -__v');
    res.json({ result: true, workoutAdded: historyAdded });
  }),
);

router.get(
  '/:userToken',
  asyncHandler(async (req: Request, res: Response) => {
    const userSelected = await User.findOne({ token: req.params.userToken });
    if (!userSelected) {
      res.json({ result: false, error: 'User not found' });
      return;
    }
    const user_Id = userSelected._id;

    const histories = await History.find({ user: user_Id })
      .select('-user -__v')
      .populate('performances.exercise');
    res.json({ result: true, histories });
  }),
);

router.delete(
  '/:historyID',
  requireUser,
  asyncHandler(async (req: Request, res: Response) => {
    const data = await History.deleteOne({
      _id: req.params.historyID,
      ...ownedBy(res, 'user'),
    });
    res.json({ result: true, deletedCount: data.deletedCount });
  }),
);

export default router;
