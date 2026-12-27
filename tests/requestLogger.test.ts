import request from 'supertest';
import app from '../src/app';
import { maskToken } from '../src/middlewares/requestLogger';
import * as db from './helpers/dbSetup';

const TOKEN = 'SECRETTOKENabcdefghijklmnopqrstu';

beforeAll(() => db.connect());
afterAll(() => db.disconnect());

it.each([
  ['GET', `/histories/${TOKEN}`, '/histories/***'],
  ['GET', `/HISTORIES/${TOKEN}/?a=1`, '/HISTORIES/***?a=1'],
  ['GET', `/usersWorkouts/${TOKEN}/suite`, '/usersWorkouts/***'],
  ['HEAD', `//usersWorkouts//${TOKEN}`, '//usersWorkouts/***'],
  ['GET', `/admin/api/me?token=${TOKEN}&a=1`, '/admin/api/me?token=***&a=1'],
  ['POST', '/usersWorkouts/addWorkout', '/usersWorkouts/addWorkout'],
  ['DELETE', '/histories/0123', '/histories/0123'],
  ['GET', '/exercises/Dos', '/exercises/Dos'],
])('%s %s', (method, url, expected) => {
  expect(maskToken(method, url)).toBe(expected);
});

it('le token n’arrive pas dans les logs', async () => {
  let output = '';
  const spy = jest.spyOn(process.stdout, 'write').mockImplementation((text) => {
    output += text;
    return true;
  });
  await request(app).get(`/histories/${TOKEN}`);
  await request(app).get(`/usersWorkouts/${TOKEN}`);
  await new Promise((resolve) => setTimeout(resolve, 50));
  spy.mockRestore();
  expect(output).toContain('/histories/***');
  expect(output).toContain('/usersWorkouts/***');
  expect(output).not.toContain(TOKEN);
});
