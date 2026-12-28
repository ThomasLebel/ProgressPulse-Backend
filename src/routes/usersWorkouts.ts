import express, { Request, Response } from 'express';
import { asyncHandler } from '../middlewares/errors';
import { ownedBy, requireUser } from '../middlewares/requireUser';
import { Exercise } from '../models/exercise';
import { User } from '../models/user';
import { UserWorkout } from '../models/userWorkout';
import { History } from '../models/history';
import { isWeightStep } from '../modules/weightStep';
import { ICustomSet, IUserWorkoutExercise } from '../types';

const router = express.Router();

function haveSameGoal(before: ICustomSet[], after: ICustomSet[] = []): boolean {
  return (
    before.length === after.length &&
    before.every(({ weight, reps }, i) => weight === after[i].weight && reps === after[i].reps)
  );
}

router.post(
  '/addWorkout',
  asyncHandler(async (req: Request, res: Response) => {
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
      await newWorkout.save();
      const userWorkout = await UserWorkout.findById(newWorkout._id)
        .populate('exercises.exercise')
        .select('-user_id');
      res.json({ result: true, userWorkout });
    } else {
      res.json({ result: false, error: 'Workout name already exist' });
    }
  }),
);

router.get(
  '/:userToken',
  asyncHandler(async (req: Request, res: Response) => {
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
  }),
);

router.delete(
  '/deleteWorkout/:workoutID',
  requireUser,
  asyncHandler(async (req: Request, res: Response) => {
    const data = await UserWorkout.deleteOne({
      _id: req.params.workoutID,
      ...ownedBy(res, 'user_id'),
    });
    res.json({ result: true, deleted: data.deletedCount });
  }),
);

router.delete(
  '/deleteExercise',
  requireUser,
  asyncHandler(async (req: Request, res: Response) => {
    const { workoutID, exerciseID } = req.body as { workoutID: string; exerciseID: string };

    const workout = await UserWorkout.findOne({ _id: workoutID, ...ownedBy(res, 'user_id') });
    if (!workout) {
      res.status(404).json({ result: false, error: 'Séance non trouvée' });
      return;
    }
    const exerciseIndex = workout.exercises.findIndex(
      (exercise) => exercise.exercise.toString() === exerciseID,
    );
    if (exerciseIndex === -1) {
      res.status(404).json({ result: false, error: 'Exercice non trouvé' });
      return;
    }
    workout.exercises.splice(exerciseIndex, 1);
    await workout.save();
    res.json({ result: true });
  }),
);

router.post(
  '/addExercise',
  requireUser,
  asyncHandler(async (req: Request, res: Response) => {
    const { workoutID, exerciseToAdd } = req.body as {
      workoutID: string;
      exerciseToAdd?: IUserWorkoutExercise;
    };
    if (!workoutID || !exerciseToAdd?.exercise) {
      res.json({ result: false, error: 'Missing or empty fields' });
      return;
    }
    const ownedWorkout = { _id: workoutID, ...ownedBy(res, 'user_id') };
    // Vérification et ajout en une seule opération : un nouvel essai, même simultané,
    // ne crée pas de doublon. $inc protège des sauvegardes faites sur une ancienne version.
    await UserWorkout.updateOne(
      { ...ownedWorkout, 'exercises.exercise': { $ne: exerciseToAdd.exercise } },
      { $push: { exercises: exerciseToAdd }, $inc: { __v: 1 } },
    );
    const updatedWorkout = await UserWorkout.findOne(ownedWorkout)
      .populate('exercises.exercise')
      .select('-user_id');
    if (!updatedWorkout) {
      res.json({ result: false, error: 'Workout not found' });
      return;
    }
    res.json({ result: true, updatedWorkout });
  }),
);

router.put(
  '/replaceExercise',
  requireUser,
  asyncHandler(async (req: Request, res: Response) => {
    const { workoutID, exerciseID, exerciseToAdd } = req.body as {
      workoutID?: string;
      exerciseID?: string;
      exerciseToAdd?: IUserWorkoutExercise;
    };
    const newID = exerciseToAdd?.exercise;
    // L'app lit toujours la première série : une liste vide la ferait planter.
    const hasSets = Array.isArray(exerciseToAdd?.customSets) && exerciseToAdd.customSets.length > 0;
    if (!workoutID || !exerciseID || !newID || !hasSets) {
      res.status(400).json({ result: false, error: 'Missing or empty fields' });
      return;
    }
    if (!(await Exercise.exists({ _id: newID }))) {
      res.status(404).json({ result: false, error: 'Exercice non trouvé' });
      return;
    }

    const ownedWorkout = { _id: workoutID, ...ownedBy(res, 'user_id') };
    // Remplacement sur place, en une seule opération : la position est gardée et un nouvel
    // essai ne change rien. $inc protège des sauvegardes faites sur une ancienne version.
    await UserWorkout.updateOne(
      { ...ownedWorkout, 'exercises.exercise': { $eq: exerciseID, $ne: newID } },
      { $set: { 'exercises.$[replaced]': exerciseToAdd }, $inc: { __v: 1 } },
      { arrayFilters: [{ 'replaced.exercise': exerciseID }] },
    );

    const updatedWorkout = await UserWorkout.findOne(ownedWorkout).select('-user_id');
    if (!updatedWorkout) {
      res.status(404).json({ result: false, error: 'Séance non trouvée' });
      return;
    }
    const ids = updatedWorkout.exercises.map(({ exercise }) => exercise.toString());
    if (!ids.includes(newID.toString())) {
      res.status(404).json({ result: false, error: 'Exercice non trouvé' });
      return;
    }
    if (ids.includes(exerciseID)) {
      res.status(409).json({ result: false, error: 'Exercice déjà présent' });
      return;
    }
    await updatedWorkout.populate('exercises.exercise');
    res.json({ result: true, updatedWorkout });
  }),
);

router.put(
  '/updateSets',
  requireUser,
  asyncHandler(async (req: Request, res: Response) => {
    const { workoutID, exerciseID, customSets, rest, weightStep } = req.body as {
      workoutID: string;
      exerciseID: string;
      customSets: unknown[];
      rest: number;
      weightStep?: unknown;
    };
    const workout = await UserWorkout.findOne({ _id: workoutID, ...ownedBy(res, 'user_id') });
    if (!workout) {
      res.json({ result: false, error: 'Séance non trouvée' });
      return;
    }
    for (const exercise of workout.exercises) {
      if (exercise.exercise.toString() === exerciseID) {
        const previousSets = exercise.customSets.map(({ weight, reps }) => ({ weight, reps }));
        exercise.customSets = customSets as any;
        exercise.rest = rest;
        // Absent dans les anciennes versions de l'app : la valeur enregistrée est gardée.
        if (isWeightStep(weightStep)) exercise.weightStep = weightStep;
        // Les échecs comptent pour un objectif : un nouvel objectif repart de zéro.
        if (!haveSameGoal(previousSets, exercise.customSets)) exercise.missedCount = 0;
      }
    }
    await workout.save();
    res.json({ result: true });
  }),
);

router.put(
  '/updateName',
  requireUser,
  asyncHandler(async (req: Request, res: Response) => {
    const { workoutID, newWorkoutName, newIcon } = req.body as {
      workoutID: string;
      newWorkoutName: string;
      newIcon: string;
    };
    if (!workoutID || !newWorkoutName) {
      res.json({ result: false, error: 'Missing or empty fields' });
      return;
    }
    const userWorkout = await UserWorkout.findOne({
      _id: workoutID,
      ...ownedBy(res, 'user_id'),
    });
    if (!userWorkout) {
      res.json({ result: false, error: 'Workout not found' });
      return;
    }
    if (userWorkout.name === newWorkoutName && userWorkout.image === newIcon) {
      res.json({ result: false, error: 'Nothing has changed' });
      return;
    }

    await History.updateMany(
      { user: userWorkout.user_id, workoutID },
      { workoutName: newWorkoutName },
    );
    userWorkout.name = newWorkoutName;
    userWorkout.image = newIcon;
    await userWorkout.save();
    res.json({ result: true });
  }),
);

export default router;
