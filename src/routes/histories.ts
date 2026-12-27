import express, { Request, Response } from 'express';
import { asyncHandler } from '../middlewares/errors';
import { ownedBy, requireUserIfReady } from '../middlewares/requireUser';
import { User } from '../models/user';
import { History } from '../models/history';
import { UserWorkout } from '../models/userWorkout';

const router = express.Router();

router.post(
  '/addWorkout',
  asyncHandler(async (req: Request, res: Response) => {
    const { date, note, performances, ressenti, user, workout } = req.body as {
      date: string;
      note: number;
      performances: unknown[];
      ressenti: string;
      user: string;
      workout: string;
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
  requireUserIfReady,
  asyncHandler(async (req: Request, res: Response) => {
    const data = await History.deleteOne({
      _id: req.params.historyID,
      ...ownedBy(res, 'user'),
    });
    res.json({ result: true, deletedCount: data.deletedCount });
  }),
);

export default router;
