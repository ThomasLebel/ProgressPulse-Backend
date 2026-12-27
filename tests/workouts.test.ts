import request from 'supertest';
import app from '../src/app';
import mongoose from 'mongoose';
import { Exercise } from '../src/models/exercise';
import { Workout } from '../src/models/workout';
import * as db from './helpers/dbSetup';

beforeAll(async () => {
  await db.connect();

  // Seed d'un exercice pour pouvoir populate
  const exercise = await Exercise.create({
    name: 'Développé couché',
    muscleGroupe: 'Pectoraux',
    description: 'Exercice de base pour les pectoraux',
    image: 'bench_press.png',
  });

  // Seed des programmes pré-définis
  await Workout.create([
    {
      name: 'UpperBody',
      difficulty: 'confirme',
      image: 'upper.png',
      exercices: [
        {
          exercice: exercise._id,
          rest: 90,
          sets: [{ weight: 60, rep: 10 }],
        },
      ],
    },
    {
      name: 'LowerBody',
      difficulty: 'debutant',
      image: 'lower.png',
      exercices: [
        {
          exercice: exercise._id,
          rest: 60,
          sets: [{ weight: 40, rep: 12 }],
        },
      ],
    },
  ]);
});

afterAll(async () => {
  await db.disconnect();
});

it('GET /workouts — retourne tous les programmes', async () => {
  const res = await request(app).get('/workouts');

  expect(res.statusCode).toBe(200);
  expect(res.body).toEqual(
    expect.objectContaining({
      result: true,
      data: expect.arrayContaining([
        expect.objectContaining({
          _id: expect.any(String),
          name: expect.any(String),
          difficulty: expect.any(String),
          exercices: expect.arrayContaining([
            expect.objectContaining({
              _id: expect.any(String),
              exercice: expect.any(String),
              rest: expect.any(Number),
              sets: expect.arrayContaining([
                expect.objectContaining({
                  _id: expect.any(String),
                  weight: expect.any(Number),
                  rep: expect.any(Number),
                }),
              ]),
            }),
          ]),
        }),
      ]),
    }),
  );
});

it('GET /workouts/byDifficulty/:difficulty — retourne les programmes filtrés', async () => {
  const res = await request(app).get('/workouts/byDifficulty/confirme');

  expect(res.statusCode).toBe(200);
  expect(res.body).toEqual(
    expect.objectContaining({
      result: true,
      data: expect.arrayContaining([
        expect.objectContaining({
          _id: expect.any(String),
          name: expect.any(String),
          difficulty: 'confirme',
          exercices: expect.arrayContaining([
            expect.objectContaining({
              _id: expect.any(String),
              exercice: expect.objectContaining({
                _id: expect.any(String),
                name: expect.any(String),
                muscleGroupe: expect.any(String),
                description: expect.any(String),
                image: expect.any(String),
              }),
              rest: expect.any(Number),
              sets: expect.arrayContaining([
                expect.objectContaining({
                  _id: expect.any(String),
                  weight: expect.any(Number),
                  rep: expect.any(Number),
                }),
              ]),
            }),
          ]),
        }),
      ]),
    }),
  );
});

it('GET /workouts/byName/:name — retourne les programmes par nom', async () => {
  const res = await request(app).get('/workouts/byName/upperbody');

  expect(res.statusCode).toBe(200);
  expect(res.body).toEqual(
    expect.objectContaining({
      result: true,
      data: expect.arrayContaining([
        expect.objectContaining({
          _id: expect.any(String),
          name: expect.any(String),
          difficulty: expect.any(String),
          exercices: expect.arrayContaining([
            expect.objectContaining({
              _id: expect.any(String),
              exercice: expect.any(String),
              rest: expect.any(Number),
              sets: expect.arrayContaining([
                expect.objectContaining({
                  _id: expect.any(String),
                  weight: expect.any(Number),
                  rep: expect.any(Number),
                }),
              ]),
            }),
          ]),
        }),
      ]),
    }),
  );
});
