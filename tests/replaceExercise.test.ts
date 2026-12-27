import request from 'supertest';
import app from '../src/app';
import { Exercise } from '../src/models/exercise';
import { User } from '../src/models/user';
import { UserWorkout } from '../src/models/userWorkout';
import * as db from './helpers/dbSetup';

const TOKEN = 'token-remplacement';
const UNKNOWN = '0123456789abcdef01234567';
let userID: string;
let workoutID: string;
let squat: string;
let press: string;
let lunge: string;

const replace = (exerciseID: string, exercise: string, customSets: object[] = [{ weight: 40, reps: 10 }]) =>
  request(app)
    .put('/usersWorkouts/replaceExercise')
    .set('Authorization', `Bearer ${TOKEN}`)
    .send({ workoutID, exerciseID, exerciseToAdd: { exercise, rest: 90, customSets } });

const storedIDs = async () =>
  (await UserWorkout.findById(workoutID))!.exercises.map((e) => e.exercise.toString());

beforeAll(async () => {
  await db.connect();
  userID = (await User.create({ token: TOKEN, email: 'r@test.com', username: 'r' })).id;
});
afterAll(() => db.disconnect());

beforeEach(async () => {
  const created = await Exercise.create([
    { name: 'Squat', muscleGroupe: 'Quadriceps' },
    { name: 'Presse', muscleGroupe: 'Quadriceps' },
    { name: 'Fentes', muscleGroupe: 'Fessiers' },
  ]);
  [squat, press, lunge] = created.map((e) => e.id as string) as [string, string, string];
  const workout = await UserWorkout.create({
    user_id: userID,
    name: 'Jambes',
    exercises: [squat, press].map((exercise) => ({
      exercise,
      rest: 60,
      customSets: [{ weight: 100, reps: 5 }],
    })),
  });
  workoutID = workout.id;
});

it('remplace à la même position et retourne la séance complète', async () => {
  const { body } = await replace(squat, lunge);
  expect(body.result).toBe(true);
  expect(body.updatedWorkout).not.toHaveProperty('user_id');
  expect(body.updatedWorkout.exercises).toEqual([
    {
      _id: expect.any(String),
      exercise: expect.objectContaining({ _id: lunge, name: 'Fentes' }),
      rest: 90,
      customSets: [{ _id: expect.any(String), weight: 40, reps: 10 }],
    },
    expect.objectContaining({ exercise: expect.objectContaining({ _id: press }), rest: 60 }),
  ]);
});

it('peut être relancé sans doublon, même en simultané', async () => {
  const responses = await Promise.all(Array.from({ length: 10 }, () => replace(squat, lunge)));
  responses.forEach(({ body }) => expect(body.result).toBe(true));
  expect(await storedIDs()).toEqual([lunge, press]);
});

it('refuse un remplaçant déjà dans le programme', async () => {
  expect((await replace(squat, press)).status).toBe(409);
  expect((await replace(squat, squat)).status).toBe(409);
  expect(await storedIDs()).toEqual([squat, press]);
});

it('refuse un exercice absent du programme ou inconnu', async () => {
  expect((await replace(UNKNOWN, lunge)).status).toBe(404);
  expect((await replace(squat, UNKNOWN)).status).toBe(404);
  expect(await storedIDs()).toEqual([squat, press]);
});

it('refuse une liste de séries vide et un identifiant invalide', async () => {
  expect((await replace(squat, lunge, [])).status).toBe(400);
  expect((await replace(squat, 'pas-un-id')).status).toBe(400);
  expect(await storedIDs()).toEqual([squat, press]);
});
