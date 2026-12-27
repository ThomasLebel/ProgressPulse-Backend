import request from 'supertest';
import app from '../src/app';
import { Exercise } from '../src/models/exercise';
import { History } from '../src/models/history';
import { User } from '../src/models/user';
import { UserWorkout } from '../src/models/userWorkout';
import * as db from './helpers/dbSetup';

const TOKEN = 'token-seances';
let userID: string;
let exerciseID: string;
let workoutID: string;

beforeAll(async () => {
  await db.connect();
  userID = (await User.create({ token: TOKEN, email: 's@test.com', username: 's' })).id;
  exerciseID = (await Exercise.create({ name: 'Squat', muscleGroupe: 'Quadriceps' })).id;
});
afterAll(() => db.disconnect());

beforeEach(async () => {
  await UserWorkout.deleteMany({});
  const workout = await UserWorkout.create({
    user_id: userID,
    name: 'Jambes',
    image: 'dumbbell',
    exercises: [{ exercise: exerciseID, rest: 60, customSets: [{ weight: 100, reps: 5 }] }],
  });
  workoutID = workout.id;
});

const expectedWorkout = (name: string) => ({
  _id: expect.any(String),
  __v: 0,
  name,
  image: 'dumbbell',
  exercises: [
    {
      _id: expect.any(String),
      exercise: expect.objectContaining({ _id: exerciseID, name: 'Squat' }),
      rest: 60,
      customSets: [{ _id: expect.any(String), weight: 100, reps: 5 }],
    },
  ],
});

it('GET /usersWorkouts/:userToken — retourne les séances de l’utilisateur', async () => {
  const { body } = await request(app).get(`/usersWorkouts/${TOKEN}`);
  expect(body).toEqual({ result: true, userWorkouts: [expectedWorkout('Jambes')] });
});

it('POST /usersWorkouts/addWorkout — crée une séance, une seule fois par nom', async () => {
  const payload = {
    userToken: TOKEN,
    name: 'Nouvelle',
    image: 'dumbbell',
    exercices: [{ exercise: exerciseID, rest: 60, customSets: [{ weight: 100, reps: 5 }] }],
  };
  const first = await request(app).post('/usersWorkouts/addWorkout').send(payload);
  expect(first.body).toEqual({ result: true, userWorkout: expectedWorkout('Nouvelle') });
  const second = await request(app).post('/usersWorkouts/addWorkout').send(payload);
  expect(second.body).toEqual({ result: false, error: 'Workout name already exist' });
});

it('DELETE /usersWorkouts/deleteWorkout/:id — supprime une séance', async () => {
  const remove = () =>
    request(app)
      .delete(`/usersWorkouts/deleteWorkout/${workoutID}`)
      .set('Authorization', `Bearer ${TOKEN}`);
  expect((await remove()).body).toEqual({ result: true, deleted: 1 });
  expect((await remove()).body).toEqual({ result: true, deleted: 0 });
});

it('DELETE /usersWorkouts/deleteExercise — retire un exercice, puis 404', async () => {
  const send = () =>
    request(app)
      .delete('/usersWorkouts/deleteExercise')
      .set('Authorization', `Bearer ${TOKEN}`)
      .send({ workoutID, exerciseID });
  expect((await send()).body).toEqual({ result: true });
  expect((await UserWorkout.findById(workoutID))!.exercises).toHaveLength(0);
  const again = await send();
  expect(again.status).toBe(404);
  expect(again.body).toEqual({ result: false, error: 'Exercice non trouvé' });
});

it('PUT /usersWorkouts/updateSets — remplace les séries et le repos', async () => {
  const { body } = await request(app)
    .put('/usersWorkouts/updateSets')
    .set('Authorization', `Bearer ${TOKEN}`)
    .send({ workoutID, exerciseID, customSets: [{ weight: 50, reps: 12 }], rest: 45 });
  expect(body).toEqual({ result: true });
  const [exercise] = (await UserWorkout.findById(workoutID).lean())!.exercises;
  expect(exercise).toMatchObject({ rest: 45, customSets: [{ weight: 50, reps: 12 }] });
});

it('PUT /usersWorkouts/updateName — renomme aussi dans l’historique', async () => {
  await History.create({ user: userID, workoutID, workoutName: 'Jambes' });
  const payload = { workoutID, newWorkoutName: 'Bas', newIcon: 'fire', token: TOKEN };
  const send = () => request(app).put('/usersWorkouts/updateName').send(payload);
  expect((await send()).body).toEqual({ result: true });
  expect(await UserWorkout.findById(workoutID).lean()).toMatchObject({ name: 'Bas', image: 'fire' });
  expect(await History.findOne({ workoutID }).lean()).toMatchObject({ workoutName: 'Bas' });
  expect((await send()).body).toEqual({ result: false, error: 'Nothing has changed' });
});
