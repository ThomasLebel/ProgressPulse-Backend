import bcrypt from 'bcrypt';
import request from 'supertest';
import app from '../src/app';
import { SigninAttempt } from '../src/models/signinAttempt';
import { User } from '../src/models/user';
import * as db from './helpers/dbSetup';

const EMAIL = 'limite@test.com';
const PASSWORD = 'motdepasse';
const IP_MAX = 20;
const EMAIL_MAX = 100;

const signin = (password: string, ip = '10.0.0.1', email = EMAIL) =>
  request(app).post('/users/signin').set('X-Forwarded-For', ip).send({ email, password });

const fail = async (count: number, ip?: string, email?: string) => {
  for (let i = 0; i < count; i += 1) {
    expect((await signin('faux', ip, email)).status).toBe(200);
  }
};

beforeAll(async () => {
  app.set('trust proxy', true); // comme dans vercel.ts
  await db.connect();
  await User.create({
    token: 'token-limite',
    email: EMAIL,
    username: 'limite',
    password: bcrypt.hashSync(PASSWORD, 4),
  });
});
beforeEach(() => SigninAttempt.deleteMany({}));
afterAll(async () => {
  app.set('trust proxy', false);
  await db.disconnect();
});

it('bloque une adresse IP après 20 échecs, même avec le bon mot de passe', async () => {
  await fail(IP_MAX);
  const res = await signin(PASSWORD);
  expect(res.status).toBe(429);
  expect(res.body).toEqual({ result: false, error: 'Trop d’essais. Réessaie dans 15 min.' });
  expect(Number(res.headers['retry-after'])).toBeGreaterThan(0);
  // Les autres utilisateurs ne sont pas gênés.
  expect((await signin(PASSWORD, '10.0.0.2')).body.result).toBe(true);
});

it('bloque l’adresse IP même si elle change de compte', async () => {
  for (let i = 0; i < IP_MAX; i += 1) await fail(1, '10.0.0.1', `${i}@test.com`);
  expect((await signin(PASSWORD)).status).toBe(429);
});

it('bloque un compte après 100 échecs venant d’adresses différentes', async () => {
  for (let i = 0; i < EMAIL_MAX; i += 1) await fail(1, `10.1.0.${i}`);
  expect((await signin(PASSWORD, '10.2.0.1')).status).toBe(429);
});

it('une adresse IP bloquée ne fait plus avancer le compteur du compte', async () => {
  await fail(IP_MAX);
  for (let i = 0; i < 10; i += 1) expect((await signin('faux')).status).toBe(429);
  const counts = (await SigninAttempt.find().lean()).map(({ count }) => count).sort();
  expect(counts).toEqual([IP_MAX, IP_MAX + 10]);
});

it('compte chaque essai quand les requêtes sont simultanées', async () => {
  const responses = await Promise.all(Array.from({ length: 40 }, () => signin('faux')));
  const statuses = responses.map(({ status }) => status);
  expect(statuses.filter((status) => status === 200)).toHaveLength(IP_MAX);
  expect(statuses.filter((status) => status === 429)).toHaveLength(40 - IP_MAX);
});

it('les connexions réussies ne comptent pas et n’effacent pas les échecs', async () => {
  await fail(IP_MAX - 1);
  for (let i = 0; i < 5; i += 1) expect((await signin(PASSWORD)).body.result).toBe(true);
  await fail(1);
  expect((await signin(PASSWORD)).status).toBe(429);
});

it('autorise de nouveau une fois le délai passé', async () => {
  await fail(IP_MAX);
  expect((await signin(PASSWORD)).status).toBe(429);
  await SigninAttempt.updateMany({}, { expiresAt: new Date(Date.now() - 1) });
  await fail(1);
  expect((await signin(PASSWORD)).body.result).toBe(true);
});

it('ne garde ni email ni adresse IP en clair, et supprime les compteurs expirés', async () => {
  await fail(1);
  const stored = JSON.stringify(await SigninAttempt.find().lean());
  expect(stored).not.toContain(EMAIL);
  expect(stored).not.toContain('10.0.0.1');
  await SigninAttempt.init();
  expect(await SigninAttempt.collection.indexes()).toContainEqual(
    expect.objectContaining({ key: { expiresAt: 1 }, expireAfterSeconds: 0 }),
  );
});
