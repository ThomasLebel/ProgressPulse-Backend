import request from 'supertest';
import app from '../src/app';
import { Exercise } from '../src/models/exercise';
import { UserWorkout } from '../src/models/userWorkout';
import * as db from './helpers/dbSetup';

let workoutID: string;
let presentID: string;
let newID: string;

const add = (exercise: string, workout = workoutID) =>
  request(app)
    .post('/usersWorkouts/addExercise')
    .send({
      workoutID: workout,
      exerciseToAdd: { exercise, rest: 90, customSets: [{ weight: 40, reps: 10 }] },
    });

beforeAll(() => db.connect());
afterAll(() => db.disconnect());

beforeEach(async () => {
  const [present, added] = await Exercise.create([
    { name: 'Squat', muscleGroupe: 'Quadriceps' },
    { name: 'Fentes', muscleGroupe: 'Fessiers' },
  ]);
  presentID = present!.id;
  newID = added!.id;
  const workout = await UserWorkout.create({
    name: 'Jambes',
    exercises: [{ exercise: presentID, rest: 60, customSets: [{ weight: 100, reps: 5 }] }],
  });
  workoutID = workout.id;
});

it('ajoute un exercice à la suite et retourne la séance complète', async () => {
  const { body } = await add(newID);
  expect(body.result).toBe(true);
  expect(body.updatedWorkout).not.toHaveProperty('user_id');
  expect(body.updatedWorkout.exercises).toEqual([
    expect.objectContaining({ exercise: expect.objectContaining({ _id: presentID }) }),
    {
      _id: expect.any(String),
      exercise: expect.objectContaining({ _id: newID, name: 'Fentes' }),
      rest: 90,
      customSets: [{ _id: expect.any(String), weight: 40, reps: 10 }],
    },
  ]);
});

it('ne modifie pas un exercice déjà présent et garde le même format de réponse', async () => {
  const { body } = await add(presentID);
  expect(body.result).toBe(true);
  expect(body.updatedWorkout.exercises).toEqual([
    expect.objectContaining({
      exercise: expect.objectContaining({ _id: presentID, name: 'Squat' }),
      rest: 60,
    }),
  ]);
});

it('n’ajoute l’exercice qu’une fois si les requêtes sont simultanées', async () => {
  const responses = await Promise.all(Array.from({ length: 10 }, () => add(newID)));
  responses.forEach(({ body }) => {
    expect(body.result).toBe(true);
    expect(body.updatedWorkout.exercises).toHaveLength(2);
  });
  expect((await UserWorkout.findById(workoutID))!.exercises).toHaveLength(2);
});

it('séance inconnue', async () => {
  const { body } = await add(newID, '0123456789abcdef01234567');
  expect(body).toEqual({ result: false, error: 'Workout not found' });
});
