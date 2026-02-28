import express, { Request, Response } from 'express';
import { User } from '../models/user';
import { History } from '../models/history';
import { UserWorkout } from '../models/userWorkout';

const router = express.Router();

router.post('/addWorkout', async (req: Request, res: Response) => {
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

  historyToAdd.save().then((data) => {
    History.findOne({ _id: data.id })
      .populate('performances.exercise')
      .select('-user -__v')
      .then((historyAdded) => {
        res.json({ result: true, workoutAdded: historyAdded });
      });
  });
});

router.get('/:userToken', async (req: Request, res: Response) => {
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
});

router.delete('/:historyID', (req: Request, res: Response) => {
  History.deleteOne({ _id: req.params.historyID }).then((data) => {
    res.json({ result: true, deletedCount: data.deletedCount });
  });
});

export default router;
