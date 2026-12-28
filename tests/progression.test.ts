import fs from 'fs';
import os from 'os';
import path from 'path';
import request from 'supertest';
import app from '../src/app';
import { Exercise } from '../src/models/exercise';
import { History } from '../src/models/history';
import { User } from '../src/models/user';
import { UserWorkout } from '../src/models/userWorkout';
import { parseExerciseInput } from '../src/modules/exerciseInput';
import { setWeightSteps } from '../scripts/lib/weightSteps';
import weightSteps from '../scripts/weight-steps.json';
import * as db from './helpers/dbSetup';

const TOKEN = 'token-progression';
const OTHER_TOKEN = 'token-autre';
let exerciseID: string;
let workoutID: string;

beforeAll(async () => {
  await db.connect();
  const user = await User.create({ token: TOKEN, email: 'p@test.com', username: 'p' });
  await User.create({ token: OTHER_TOKEN, email: 'o@test.com', username: 'o' });
  exerciseID = (await Exercise.create({ name: 'Squat', muscleGroupe: 'Quadriceps' })).id;
  const workout = await UserWorkout.create({ user_id: user._id, name: 'Jambes', exercises: [] });
  workoutID = workout.id;
});
afterAll(() => db.disconnect());

const GOAL = [{ weight: 50, reps: 12 }];
beforeEach(async () => {
  await History.deleteMany({});
  await UserWorkout.updateOne(
    { _id: workoutID },
    { exercises: [{ exercise: exerciseID, rest: 60, customSets: GOAL, weightStep: 5, missedCount: 2 }] },
  );
});

const getExercise = async () => (await UserWorkout.findById(workoutID).lean())!.exercises[0];
const updateSets = (body: object) =>
  request(app)
    .put('/usersWorkouts/updateSets')
    .set('Authorization', `Bearer ${TOKEN}`)
    .send({ workoutID, exerciseID, customSets: GOAL, rest: 60, ...body });
const addHistory = (missedCounts: unknown, user = TOKEN) =>
  request(app)
    .post('/histories/addWorkout')
    .send({ user, workout: workoutID, date: '2027-01-01', performances: [], missedCounts });

describe('updateSets', () => {
  it('remet les échecs à zéro si l’objectif change, et garde le pas s’il n’est pas envoyé', async () => {
    await updateSets({ customSets: [{ weight: 50, reps: 10 }] });
    expect(await getExercise()).toMatchObject({ missedCount: 0, weightStep: 5 });
  });

  it('garde les échecs si seul le repos ou le pas change', async () => {
    await updateSets({ rest: 90, weightStep: 2.5 });
    expect(await getExercise()).toMatchObject({ rest: 90, missedCount: 2, weightStep: 2.5 });
  });

  it.each([0, -1, 51, '5', null])('ignore le pas invalide %j', async (weightStep) => {
    expect((await updateSets({ weightStep })).body).toEqual({ result: true });
    expect(await getExercise()).toMatchObject({ weightStep: 5 });
  });
});

describe('histories/addWorkout', () => {
  it('enregistre les échecs avec la séance', async () => {
    expect((await addHistory({ [exerciseID]: 3 })).body.result).toBe(true);
    expect(await getExercise()).toMatchObject({ missedCount: 3, customSets: GOAL });
  });

  it.each([undefined, null, 'x', [1], { abc: 1 }, { $set: 1 }])('accepte %j sans rien changer', async (value) => {
    expect((await addHistory(value)).body.result).toBe(true);
    expect(await getExercise()).toMatchObject({ missedCount: 2 });
    expect(await History.countDocuments()).toBe(1);
  });

  it.each([-1, 1.5, '3', { $inc: 1 }])('ignore le nombre invalide %j', async (count) => {
    expect((await addHistory({ [exerciseID]: count })).body.result).toBe(true);
    expect(await getExercise()).toMatchObject({ missedCount: 2 });
  });

  it('ne touche pas à la séance d’un autre utilisateur', async () => {
    await addHistory({ [exerciseID]: 9 }, OTHER_TOKEN);
    expect(await getExercise()).toMatchObject({ missedCount: 2 });
  });
});

describe('pas de charge du back-office', () => {
  it.each([
    ['2,5', 2.5],
    [' 5 ', 5],
    [1.25, 1.25],
    ['', ''],
  ])('lit %j', (value, expected) => {
    expect(parseExerciseInput({ weightStep: value })).toEqual({ weightStep: expected });
  });

  it.each(['abc', '0', '-2', 51, null, {}])('refuse %j', (value) => {
    expect(() => parseExerciseInput({ weightStep: value })).toThrow('pas de charge');
  });
});

describe('script set:weight-steps', () => {
  const backupDir = fs.mkdtempSync(path.join(os.tmpdir(), 'steps-'));
  const run = (apply: boolean, name = 'Squat') =>
    setWeightSteps({
      entries: [{ _id: exerciseID, name, muscleGroupe: 'Quadriceps', weightStep: 5 }],
      backupDir,
      apply,
      log: () => {},
    });
  const getStep = async () => (await Exercise.findById(exerciseID).lean())!.weightStep;

  it('simule, écrit, puis ne modifie plus rien', async () => {
    expect(await run(false)).toMatchObject({ updated: 1, exitCode: 0 });
    expect(await getStep()).toBeUndefined();
    expect(await run(true, 'Autre')).toMatchObject({ exitCode: 1, updated: 0 });
    expect(await getStep()).toBeUndefined();
    expect(await run(true)).toMatchObject({ updated: 1, backupFile: expect.any(String) });
    expect(await getStep()).toBe(5);
    expect(await run(true)).toMatchObject({ updated: 0, skipped: 1, exitCode: 0 });
  });

  it('la liste fournie est valide et sans doublon', () => {
    expect(new Set(weightSteps.map(({ _id }) => _id)).size).toBe(weightSteps.length);
    weightSteps.forEach(({ weightStep }) => expect(weightStep).toBeGreaterThan(0));
  });
});
