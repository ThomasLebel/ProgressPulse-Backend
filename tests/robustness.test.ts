import bcrypt from 'bcrypt';
import mongoose from 'mongoose';
import request from 'supertest';
import app from '../src/app';
import { Exercise } from '../src/models/exercise';
import { History } from '../src/models/history';
import { User } from '../src/models/user';
import { UserWorkout } from '../src/models/userWorkout';
import { Workout } from '../src/models/workout';
import exercisesRouter from '../src/routes/exercises';
import historiesRouter from '../src/routes/histories';
import usersRouter from '../src/routes/users';
import usersWorkoutsRouter from '../src/routes/usersWorkouts';
import workoutsRouter from '../src/routes/workouts';
import * as db from './helpers/dbSetup';

type Method = 'get' | 'post' | 'put' | 'delete';
type Body = Record<string, unknown>;
type Route = [Method, string, Body?];

const VICTIM = 'token-victime';
const ID = '0123456789abcdef01234567';
const account = { token: VICTIM, email: 'v@test.com', password: 'motdepasse' };

/** Toutes les anciennes routes avec un corps complet et valide. */
const ROUTES: Route[] = [
  ['get', '/exercises'],
  ['get', '/exercises/Dos'],
  ['get', '/workouts'],
  ['get', '/workouts/byDifficulty/x'],
  ['get', '/workouts/byName/x'],
  ['get', '/users'],
  ['post', '/users/signup', { email: 'n@test.com', username: 'n', password: 'x' }],
  ['post', '/users/signin', { email: account.email, password: account.password }],
  ['put', '/users/changeSound', { token: VICTIM, newSound: 'Gong' }],
  ['put', '/users/changeEmail', account],
  ['put', '/users/changePassword', { ...account, newPassword: 'nouveau' }],
  ['post', '/users/changeUsername', { ...account, username: 'neuf' }],
  ['post', '/users/addWeight', { token: VICTIM, weight: '70' }],
  [
    'post',
    '/users/weightTarget',
    { token: VICTIM, weight: '70', date: '2027-01-01', objectif: 'Loss', initialWeight: '80' },
  ],
  ['post', '/users/forgotPassword', { email: 'inconnu@test.com' }],
  ['post', '/users/verifyResetToken', { email: account.email, token: 'faux' }],
  [
    'post',
    '/users/changeForgottenPassword',
    { email: account.email, token: 'faux', newPassword: 'x' },
  ],
  ['get', `/usersWorkouts/${VICTIM}`],
  ['post', '/usersWorkouts/addWorkout', { userToken: VICTIM, name: 'N', image: 'i', exercices: [] }],
  ['delete', `/usersWorkouts/deleteWorkout/${ID}`],
  ['delete', '/usersWorkouts/deleteExercise', { workoutID: ID, exerciseID: ID }],
  ['post', '/usersWorkouts/addExercise', { workoutID: ID, exerciseToAdd: { exercise: ID } }],
  [
    'put',
    '/usersWorkouts/replaceExercise',
    { workoutID: ID, exerciseID: ID, exerciseToAdd: { exercise: ID } },
  ],
  ['put', '/usersWorkouts/updateSets', { workoutID: ID, exerciseID: ID, customSets: [], rest: 1 }],
  [
    'put',
    '/usersWorkouts/updateName',
    { workoutID: ID, newWorkoutName: 'N', newIcon: 'i', token: VICTIM },
  ],
  ['get', `/histories/${VICTIM}`],
  [
    'post',
    '/histories/addWorkout',
    { user: VICTIM, workout: ID, date: '2027-01-01', performances: [] },
  ],
  ['delete', `/histories/${ID}`],
];

const NOT_TEXT_FIELDS = [
  'weight',
  'initialWeight',
  'rest',
  'customSets',
  'exercices',
  'performances',
  'exerciseToAdd',
];
/** Chaque champ texte de chaque route, remplacé par une valeur qui n'est pas un texte. */
const HOSTILE = ROUTES.flatMap(([method, url, body = {}]) =>
  Object.keys(body)
    .filter((field) => !NOT_TEXT_FIELDS.includes(field))
    .flatMap((field) =>
      [{ $ne: null }, 5, ['x'], true].map(
        (value) => [method, url, field, { ...body, [field]: value }] as const,
      ),
    ),
);

const send = (method: Method, url: string, body: object | null = null) =>
  request(app)
    [method](url)
    .set('Authorization', `Bearer ${VICTIM}`)
    .timeout(5000)
    .send(body ?? undefined);

/** Jest passe `done` à la place d'une valeur absente : chaque ligne doit donc être complète. */
const rows = (routes: Route[]) =>
  routes.map(([method, url, body]) => [method, url, body ?? null] as const);

const models = [User, UserWorkout, History, Exercise, Workout];
const snapshot = async () =>
  JSON.stringify(
    await Promise.all(models.map((model) => model.collection.find({}).sort({ _id: 1 }).toArray())),
  );

beforeAll(async () => {
  await db.connect();
  const user = await User.create({
    ...account,
    username: 'victime',
    password: bcrypt.hashSync(account.password, 4),
  });
  await UserWorkout.create({
    _id: ID,
    user_id: user._id,
    name: 'Séance',
    exercises: [{ exercise: ID, rest: 1 }],
  });
  await History.create({ user: user._id, workoutID: ID, workoutName: 'Séance' });
  await Exercise.create({ name: 'Tirage', muscleGroupe: 'Dos' });
  await Workout.create({ name: 'Complet', difficulty: 'Débutant' });
});
afterEach(() => jest.restoreAllMocks());
afterAll(() => db.disconnect());

it('la liste ci-dessus couvre toutes les routes', () => {
  const routers = [
    exercisesRouter,
    historiesRouter,
    usersRouter,
    usersWorkoutsRouter,
    workoutsRouter,
  ];
  const count = routers.flatMap((router) => router.stack.filter((layer) => layer.route)).length;
  expect(ROUTES).toHaveLength(count);
});

it.each(HOSTILE)('%s %s refuse une valeur non texte : %s', async (method, url, _field, body) => {
  const before = await snapshot();
  const res = await send(method, url, body);
  expect(res.status).toBe(200);
  expect(res.body).toEqual({ result: false, error: 'Invalid field' });
  expect(await snapshot()).toBe(before);
});

it.each([
  [{ workoutID: ID, exerciseToAdd: { exercise: { $ne: null } } }],
  [{ workoutID: ID, exerciseToAdd: 'x' }],
  [[{ token: VICTIM }]],
])('refuse %j', async (body) => {
  const before = await snapshot();
  const res = await send('post', '/usersWorkouts/addExercise', body);
  expect(res.body).toEqual({ result: false, error: 'Invalid field' });
  expect(await snapshot()).toBe(before);
});

it.each(rows(ROUTES.filter(([, , body]) => body)))(
  '%s %s : champs absents ou null',
  async (method, url, body) => {
    const before = await snapshot();
    const empty = Object.fromEntries(Object.keys(body!).map((field) => [field, null]));
    for (const sent of [{}, empty]) {
      const res = await send(method, url, sent);
      expect(res.type).toBe('application/json');
      expect(res.body.result).toBe(false);
    }
    expect(await snapshot()).toBe(before);
  },
);

const INVALID: Route[] = [
  ['delete', '/histories/abc'],
  ['delete', '/usersWorkouts/deleteWorkout/abc'],
  ['delete', '/usersWorkouts/deleteExercise', { workoutID: 'abc', exerciseID: ID }],
  ['post', '/usersWorkouts/addExercise', { workoutID: 'abc', exerciseToAdd: { exercise: ID } }],
  ['post', '/usersWorkouts/addExercise', { workoutID: ID, exerciseToAdd: { exercise: 'abc' } }],
  ['put', '/usersWorkouts/updateSets', { workoutID: 'abc' }],
  ['put', '/usersWorkouts/updateSets', { workoutID: ID, exerciseID: ID, rest: 'x' }],
  ['put', '/usersWorkouts/updateName', { workoutID: 'abc', newWorkoutName: 'N', token: VICTIM }],
  ['post', '/usersWorkouts/addWorkout', { userToken: VICTIM, name: 'N', image: 'i', exercices: ['x'] }],
  ['post', '/histories/addWorkout', { user: VICTIM, workout: 'abc', date: '2027-01-01' }],
  ['post', '/histories/addWorkout', { user: VICTIM, workout: ID, date: 'jamais' }],
  [
    'post',
    '/users/weightTarget',
    { token: VICTIM, weight: 1, date: 'jamais', objectif: 'x', initialWeight: 1 },
  ],
  ['get', '/exercises/%E0%A4%A'],
];
it.each(rows(INVALID))('%s %s %j : 400 en JSON', async (method, url, body) => {
  const before = await snapshot();
  const res = await send(method, url, body);
  expect(res.status).toBe(400);
  expect(res.body).toEqual({ result: false, error: 'Requête invalide' });
  expect(await snapshot()).toBe(before);
});

it('JSON invalide : 400 en JSON', async () => {
  const res = await request(app)
    .post('/users/signin')
    .set('Content-Type', 'application/json')
    .send('{');
  expect(res.status).toBe(400);
  expect(res.body).toEqual({ result: false, error: 'Requête invalide' });
});

it.each(rows(ROUTES.filter(([, url]) => url !== '/users')))(
  '%s %s : base en panne',
  async (method, url, body) => {
    const failure = new Error('secret interne');
    jest.spyOn(console, 'error').mockImplementation(() => {});
    jest.spyOn(mongoose.Query.prototype, 'exec').mockRejectedValue(failure);
    const res = await send(method, url, body);
    expect(res.status).toBe(500);
    expect(res.body).toEqual({ result: false, error: 'Erreur interne du serveur' });
  },
);

const SAVING = /signup|change(Sound|Email|Password|Username)$|addWeight|weightTarget/;
it.each(rows(ROUTES.filter(([, url]) => SAVING.test(url))))(
  '%s %s : échec de l’enregistrement',
  async (method, url, body) => {
    jest.spyOn(console, 'error').mockImplementation(() => {});
    jest.spyOn(User.prototype, 'save').mockRejectedValue(new Error('secret interne'));
    const res = await send(method, url, body);
    expect(res.status).toBe(500);
    expect(res.text).not.toContain('secret interne');
  },
);

it.each(['.*', '(', '[^]', 'D.s'])('un nom de muscle est cherché tel quel : %s', async (name) => {
  const text = encodeURIComponent(name);
  expect((await send('get', `/exercises/${text}`)).body.result).toBe(false);
  expect((await send('get', `/workouts/byName/${text}`)).body).toEqual({ result: true, data: [] });
  const difficulty = await send('get', `/workouts/byDifficulty/${text}`);
  expect(difficulty.body).toEqual({ result: true, data: [] });
});

it('garde la recherche sans casse, et par fin de texte pour les programmes', async () => {
  expect((await send('get', '/exercises/dos')).body.data).toHaveLength(1);
  expect((await send('get', '/exercises/os')).body.result).toBe(false);
  expect((await send('get', '/workouts/byName/PLET')).body.data).toHaveLength(1);
  const url = `/workouts/byDifficulty/${encodeURIComponent('débutant')}`;
  expect((await send('get', url)).body.data).toHaveLength(1);
});
