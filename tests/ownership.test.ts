import request from 'supertest';
import { TOKEN_OPTIONAL } from '../src/middlewares/requireUser';
import app from '../src/app';
import { Exercise } from '../src/models/exercise';
import { History } from '../src/models/history';
import { User } from '../src/models/user';
import { UserWorkout } from '../src/models/userWorkout';
import * as db from './helpers/dbSetup';

type Method = 'delete' | 'post' | 'put';

const OWNER = 'token-proprietaire';
const OTHER = 'token-autre';
const WORKOUT = '0123456789abcdef01234567';
const HISTORY = '0123456789abcdef01234568';
const SQUAT = '0123456789abcdef01234569';
const LUNGE = '0123456789abcdef0123456a';

const UPDATE_NAME = '/usersWorkouts/updateName';
const ROUTES: [Method, string, object][] = [
  ['delete', `/usersWorkouts/deleteWorkout/${WORKOUT}`, {}],
  ['delete', '/usersWorkouts/deleteExercise', { workoutID: WORKOUT, exerciseID: SQUAT }],
  [
    'post',
    '/usersWorkouts/addExercise',
    { workoutID: WORKOUT, exerciseToAdd: { exercise: LUNGE, rest: 60, customSets: [] } },
  ],
  [
    'put',
    '/usersWorkouts/updateSets',
    { workoutID: WORKOUT, exerciseID: SQUAT, customSets: [], rest: 10 },
  ],
  ['put', UPDATE_NAME, { workoutID: WORKOUT, newWorkoutName: 'Bas', newIcon: 'fire' }],
  ['delete', `/histories/${HISTORY}`, {}],
];
const WITHOUT_TOKEN = ROUTES.filter(([, url]) => url !== UPDATE_NAME);

const send = (method: Method, url: string, body: object, authorization?: string) => {
  const req = request(app)[method](url);
  if (authorization !== undefined) req.set('Authorization', authorization);
  return req.send(body);
};

const snapshot = async () =>
  JSON.stringify([await UserWorkout.find().lean(), await History.find().lean()]);

beforeAll(async () => {
  await db.connect();
  await User.create([
    { token: OWNER, email: 'p@test.com', username: 'p' },
    { token: OTHER, email: 'o@test.com', username: 'o' },
  ]);
  await Exercise.create([
    { _id: SQUAT, name: 'Squat' },
    { _id: LUNGE, name: 'Fentes' },
  ]);
});
afterAll(() => db.disconnect());

beforeEach(async () => {
  await Promise.all([UserWorkout.deleteMany({}), History.deleteMany({})]);
  const owner = await User.findOne({ token: OWNER });
  await UserWorkout.create({
    _id: WORKOUT,
    user_id: owner!._id,
    name: 'Jambes',
    image: 'dumbbell',
    exercises: [{ exercise: SQUAT, rest: 60, customSets: [{ weight: 100, reps: 5 }] }],
  });
  await History.create({
    _id: HISTORY,
    user: owner!._id,
    workoutID: WORKOUT,
    workoutName: 'Jambes',
  });
});
afterEach(() => app.disable(TOKEN_OPTIONAL));

describe.each([false, true])('token facultatif : %s', (isOptional) => {
  beforeEach(() => app.set(TOKEN_OPTIONAL, isOptional));

  it.each(ROUTES)('%s %s : propriétaire accepté', async (method, url, body) => {
    const before = await snapshot();
    const res = await send(method, url, body, `Bearer ${OWNER}`);
    expect(res.status).toBe(200);
    expect(res.body.result).toBe(true);
    expect(await snapshot()).not.toBe(before);
  });

  it.each(ROUTES)('%s %s : autre utilisateur refusé', async (method, url, body) => {
    const before = await snapshot();
    const res = await send(method, url, body, `Bearer ${OTHER}`);
    // Même réponse que pour un document inexistant.
    expect(res.body.deleted ?? res.body.deletedCount ?? res.body.result).toBeFalsy();
    expect(await snapshot()).toBe(before);
  });

  it.each(ROUTES)('%s %s : token invalide refusé', async (method, url, body) => {
    const before = await snapshot();
    for (const authorization of ['Bearer inconnu', 'Bearer ', '', OWNER]) {
      const res = await send(method, url, body, authorization);
      expect(res.status).toBe(401);
      expect(res.body).toEqual({ result: false, error: 'Connexion requise' });
    }
    expect(await snapshot()).toBe(before);
  });
});

it.each(ROUTES)('%s %s : absence de token refusée', async (method, url, body) => {
  const before = await snapshot();
  const res = await send(method, url, body);
  expect(res.status).toBe(401);
  expect(await snapshot()).toBe(before);
});

describe('transition avec l’ancienne app', () => {
  beforeEach(() => app.enable(TOKEN_OPTIONAL));

  it.each(WITHOUT_TOKEN)('%s %s : encore acceptée sans token', async (method, url, body) => {
    const before = await snapshot();
    expect((await send(method, url, body)).body.result).toBe(true);
    expect(await snapshot()).not.toBe(before);
  });

  it('updateName garde le token du corps, déjà envoyé par l’ancienne app', async () => {
    const [, url, body] = ROUTES.find(([, path]) => path === UPDATE_NAME)!;
    expect((await send('put', url, body)).status).toBe(401);
    expect((await send('put', url, { ...body, token: OTHER })).body.result).toBe(false);
    expect((await send('put', url, { ...body, token: OWNER })).body.result).toBe(true);
    expect(await History.findById(HISTORY).lean()).toMatchObject({ workoutName: 'Bas' });
  });
});
