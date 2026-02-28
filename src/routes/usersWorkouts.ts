import express, { Request, Response } from 'express';
import { User } from '../models/user';
import { UserWorkout } from '../models/userWorkout';
import { History } from '../models/history';

const router = express.Router();

router.post('/addWorkout', async (req: Request, res: Response) => {
  const { userToken, name, exercices, image } = req.body as {
    userToken: string;
    name: string;
    exercices: unknown[];
    image: string;
  };
  if (!userToken || !name || !exercices || !image) {
    res.json({ result: false, error: 'Missing or empty fields' });
    return;
  }

  const user = await User.findOne({ token: userToken });
  if (!user) {
    res.json({ result: false, error: 'User not found' });
    return;
  }

  const user_Id = user._id;

  const existing = await UserWorkout.findOne({ user_id: user_Id, name });
  if (!existing) {
    const newWorkout = new UserWorkout({
      user_id: user_Id,
      name,
      exercises: exercices,
      image,
    });
    newWorkout.save().then(() => {
      UserWorkout.findById(newWorkout._id)
        .populate('exercises.exercise')
        .select('-user_id')
        .then((data) => res.json({ result: true, userWorkout: data }));
    });
  } else {
    res.json({ result: false, error: 'Workout name already exist' });
  }
});

router.get('/:userToken', async (req: Request, res: Response) => {
  const { userToken } = req.params;
  if (!userToken) {
    res.json({ result: false, error: 'Missing or empty field' });
    return;
  }
  const user = await User.findOne({ token: userToken });
  if (!user) {
    res.json({ result: false, error: 'User not found' });
    return;
  }
  const userWorkouts = await UserWorkout.find({ user_id: user._id })
    .populate('exercises.exercise')
    .select('-user_id');
  if (userWorkouts.length === 0) {
    res.json({ result: false, error: 'No workouts found' });
    return;
  }
  res.json({ result: true, userWorkouts });
});

router.delete('/deleteWorkout/:workoutID', (req: Request, res: Response) => {
  const workoutID = req.params.workoutID;
  UserWorkout.deleteOne({ _id: workoutID }).then((data) => {
    res.json({ result: true, deleted: data.deletedCount });
  });
});

router.delete('/deleteExercise', (req: Request, res: Response) => {
  const { workoutID, exerciseID } = req.body as { workoutID: string; exerciseID: string };

  UserWorkout.findOne({ _id: workoutID }).then((workout) => {
    if (!workout) {
      res.status(404).json({ error: 'Séance non trouvée' });
      return;
    }
    const exerciseIndex = workout.exercises.findIndex(
      (exercise) => exercise.exercise.toString() === exerciseID,
    );
    if (exerciseIndex === -1) {
      res.status(404).json({ error: 'Exercice non trouvé' });
      return;
    }
    workout.exercises.splice(exerciseIndex, 1);
    workout.save().then(() => {
      res.json({ result: true });
    });
  });
});

router.post('/addExercise', (req: Request, res: Response) => {
  const { workoutID, exerciseToAdd } = req.body as { workoutID: string; exerciseToAdd: unknown };
  UserWorkout.findOne({ _id: workoutID }).then((workout) => {
    if (!workout) {
      res.json({ result: false, error: 'Workout not found' });
      return;
    }
    workout.exercises.push(exerciseToAdd as any);
    workout.save().then(() => {
      UserWorkout.findOne({ _id: workoutID })
        .populate('exercises.exercise')
        .select('-user_id')
        .then((updatedWorkout) => {
          res.json({ result: true, updatedWorkout });
        });
    });
  });
});

router.put('/updateSets', (req: Request, res: Response) => {
  const { workoutID, exerciseID, customSets, rest } = req.body as {
    workoutID: string;
    exerciseID: string;
    customSets: unknown[];
    rest: number;
  };
  UserWorkout.findById(workoutID).then((workout) => {
    if (!workout) {
      res.json({ result: false, error: 'Séance non trouvée' });
      return;
    }
    for (const exercise of workout.exercises) {
      if (exercise.exercise.toString() === exerciseID) {
        exercise.customSets = customSets as any;
        exercise.rest = rest;
      }
    }
    workout.save().then(() => {
      res.json({ result: true });
    });
  });
});

router.put('/updateName', async (req: Request, res: Response) => {
  const { workoutID, newWorkoutName, newIcon, token } = req.body as {
    workoutID: string;
    newWorkoutName: string;
    newIcon: string;
    token: string;
  };
  if (!workoutID || !newWorkoutName || !token) {
    res.json({ result: false, error: 'Missing or empty fields' });
    return;
  }
  const userWorkout = await UserWorkout.findById(workoutID);
  if (!userWorkout) {
    res.json({ result: false, error: 'Workout not found' });
    return;
  }
  if (userWorkout.name === newWorkoutName && userWorkout.image === newIcon) {
    res.json({ result: false, error: 'Nothing has changed' });
    return;
  }

  const user = await User.findOne({ token });
  if (!user) {
    res.json({ result: false, error: 'User not found' });
    return;
  }
  const historyUser = await History.find({ user: user._id, workoutID });
  if (historyUser.length > 0) {
    await History.updateMany(
      { user: user._id, workoutID },
      { workoutName: newWorkoutName },
    );
  }
  userWorkout.name = newWorkoutName;
  userWorkout.image = newIcon;
  userWorkout.save().then(() => {
    res.json({ result: true });
  });
});

export default router;
