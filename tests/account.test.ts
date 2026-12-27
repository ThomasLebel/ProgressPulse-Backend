import bcrypt from 'bcrypt';
import request from 'supertest';
import app from '../src/app';
import { User } from '../src/models/user';
import { createResetCode } from '../src/modules/resetCode';
import * as db from './helpers/dbSetup';

const TOKEN = 'token-compte';
const EMAIL = 'compte@test.com';
const PASSWORD = 'motdepasse';

beforeAll(() => db.connect());
afterAll(() => db.disconnect());

beforeEach(async () => {
  await User.deleteMany({});
  await User.create([
    { token: TOKEN, email: EMAIL, username: 'compte', password: bcrypt.hashSync(PASSWORD, 4) },
    { token: 'autre', email: 'autre@test.com', username: 'autre' },
  ]);
});

describe('PUT /users/changeEmail', () => {
  const send = (email: string) =>
    request(app).put('/users/changeEmail').send({ token: TOKEN, email, password: PASSWORD });

  it('refuse l’email d’un autre compte', async () => {
    const { body } = await send('autre@test.com');
    expect(body).toEqual({ result: false, error: 'Email already used' });
    expect(await User.countDocuments({ email: 'autre@test.com' })).toBe(1);
  });

  it.each([EMAIL, 'nouveau@test.com'])('accepte %s', async (email) => {
    expect((await send(email)).body).toEqual({ result: true, newEmail: email });
  });
});

it('POST /users/changeUsername', async () => {
  const send = (username: string) =>
    request(app)
      .post('/users/changeUsername')
      .send({ token: TOKEN, email: EMAIL, password: PASSWORD, username });
  expect((await send('compte')).body).toEqual({ result: false, error: 'Username has not changed' });
  expect((await send('autre')).body).toEqual({ result: false, error: 'Username already used' });
  expect((await send('neuf')).body).toEqual({ result: true, newUsername: 'neuf' });
});

it('PUT /users/changePassword garde le token : l’app installée reste connectée', async () => {
  const { body } = await request(app)
    .put('/users/changePassword')
    .send({ token: TOKEN, email: EMAIL, password: PASSWORD, newPassword: 'nouveau' });
  expect(body).toEqual({ result: true });
  const user = await User.findOne({ email: EMAIL });
  expect(user!.token).toBe(TOKEN);
  expect(bcrypt.compareSync('nouveau', user!.password)).toBe(true);
});

it('POST /users/weightTarget', async () => {
  const { body } = await request(app).post('/users/weightTarget').send({
    token: TOKEN,
    weight: '70,5',
    date: '2027-01-01T00:00:00.000Z',
    objectif: 'Loss',
    initialWeight: 80,
  });
  expect(body).toEqual({
    result: true,
    weightTarget: {
      weight: 70.5,
      date: '2027-01-01T00:00:00.000Z',
      objectif: 'Loss',
      initialWeight: 80,
    },
  });
});

it('POST /users/changeForgottenPassword crée un nouveau token', async () => {
  const code = await createResetCode((await User.findOne({ email: EMAIL }))!);
  const { body } = await request(app)
    .post('/users/changeForgottenPassword')
    .send({ email: EMAIL, token: code, newPassword: 'nouveau' });
  expect(body).toEqual({ result: true, message: 'Mot de passe modifié' });
  expect(await User.findOne({ token: TOKEN })).toBeNull();

  const signin = await request(app)
    .post('/users/signin')
    .send({ email: EMAIL, password: 'nouveau' });
  expect(signin.body.userInfos.token).toMatch(/^[\w-]{32}$/);
});
