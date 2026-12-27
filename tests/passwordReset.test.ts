import bcrypt from 'bcrypt';
import request from 'supertest';
import app from '../src/app';
import { User } from '../src/models/user';
import * as db from './helpers/dbSetup';

// Aucun mail n'est envoyé : on récupère le texte pour y lire le code.
const mockSentTexts: string[] = [];
let mockSendError: Error | null = null;
jest.mock('nodemailer', () => ({
  createTransport: () => ({
    sendMail: async (options: { text: string }) => {
      if (mockSendError) throw mockSendError;
      mockSentTexts.push(options.text);
      return { response: 'ok' };
    },
  }),
}));

const email = 'reset@test.com';

const post = (route: string, body: object) => request(app).post(`/users/${route}`).send(body);

async function requestCode(): Promise<string> {
  const res = await post('forgotPassword', { email });
  expect(res.body.result).toBe(true);
  return mockSentTexts[mockSentTexts.length - 1].match(/: ([0-9a-f]+)/)![1];
}

beforeAll(async () => {
  await db.connect();
  await User.create({
    token: 'RESETTEST',
    email,
    username: 'reset',
    password: bcrypt.hashSync('ancien', 10),
  });
});

afterAll(async () => {
  await db.disconnect();
});

it('change le mot de passe avec un code valide, utilisable une seule fois', async () => {
  const code = await requestCode();
  expect(code).toHaveLength(8);

  expect((await post('verifyResetToken', { email, token: code })).body.result).toBe(true);
  const change = { email, token: code, newPassword: 'nouveau' };
  expect((await post('changeForgottenPassword', change)).body.result).toBe(true);
  expect((await post('signin', { email, password: 'nouveau' })).body.result).toBe(true);
  expect((await post('changeForgottenPassword', change)).body.result).toBe(false);
});

it('refuse le bon code après trop d\'essais, même simultanés', async () => {
  const code = await requestCode();
  await Promise.all(
    Array.from({ length: 10 }, () => post('verifyResetToken', { email, token: 'mauvais' })),
  );
  expect((await post('verifyResetToken', { email, token: code })).body.result).toBe(false);

  // Un nouveau code débloque l'utilisateur.
  const newCode = await requestCode();
  expect((await post('verifyResetToken', { email, token: newCode })).body.result).toBe(true);
});

it('refuse un code expiré', async () => {
  const code = await requestCode();
  await User.updateOne({ email }, { resetTokenExpiresAt: new Date(Date.now() - 1000) });
  expect((await post('verifyResetToken', { email, token: code })).body.result).toBe(false);
});

it('refuse les valeurs manquantes ou qui ne sont pas du texte', async () => {
  await requestCode();
  const anyValue = { $ne: null };
  expect((await post('forgotPassword', { email: anyValue })).body.result).toBe(false);
  expect((await post('verifyResetToken', { email: anyValue, token: 'x' })).body.result).toBe(false);
  expect((await post('verifyResetToken', { email })).body.result).toBe(false);
});

it('l’échec de l’envoi donne un texte, sans détail interne ni adresse dans les logs', async () => {
  const logged = jest.spyOn(console, 'error').mockImplementation(() => {});
  mockSendError = Object.assign(new Error(`550 ${email} rejected`), { code: 'EENVELOPE' });
  const { body } = await post('forgotPassword', { email });
  mockSendError = null;
  expect(body).toEqual({ result: false, error: "L'email n'a pas pu être envoyé" });
  expect(JSON.stringify(logged.mock.calls)).not.toContain(email);
  logged.mockRestore();
});
