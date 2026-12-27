/// <reference types="jest" />
import bcrypt from "bcrypt";
import request from "supertest";
import app from "../src/app";
import { Exercise } from "../src/models/exercise";
import { User } from "../src/models/user";
import { UserWorkout } from "../src/models/userWorkout";
import * as db from "./helpers/dbSetup";

const USER_TOKEN = "HISTORYTEST0000111122223333444455";

let userWorkoutId: string;
let createdHistoryId: string;

beforeAll(async () => {
  await db.connect();

  const exercise = await Exercise.create({
    name: "Squat",
    muscleGroupe: "Quadriceps",
    description: "Exercice de base pour les jambes",
    image: "squat.png",
  });

  const user = await User.create({
    token: USER_TOKEN,
    email: "history@test.com",
    username: "historyuser",
    password: bcrypt.hashSync("123", 10),
    sound: "Alarm",
    weight: [],
  });

  const userWorkout = await UserWorkout.create({
    user_id: user._id,
    name: "Ma séance jambes",
    image: "legs.png",
    exercises: [
      {
        exercise: exercise._id,
        rest: 90,
        customSets: [{ weight: 80, reps: 8 }],
      },
    ],
  });

  userWorkoutId = (userWorkout._id as { toString(): string }).toString();
});

afterAll(async () => {
  await db.disconnect();
});

it("POST /histories/addWorkout — ajoute une séance à l'historique", async () => {
  const res = await request(app).post("/histories/addWorkout").send({
    date: "2024-12-13T10:44:13.532Z",
    note: 4,
    performances: [],
    ressenti: "Super Séance",
    user: USER_TOKEN,
    workout: userWorkoutId,
  });

  expect(res.statusCode).toBe(200);
  expect(res.body.result).toBe(true);
  expect(res.body.workoutAdded).toEqual(
    expect.objectContaining({
      _id: expect.any(String),
      date: "2024-12-13T10:44:13.532Z",
      note: 4,
      performances: expect.any(Array),
      ressenti: "Super Séance",
      workoutName: "Ma séance jambes",
      workoutID: userWorkoutId,
    }),
  );

  createdHistoryId = res.body.workoutAdded._id;
});

it("GET /histories/:userToken — retourne l'historique de l'utilisateur", async () => {
  const res = await request(app).get(`/histories/${USER_TOKEN}`);

  expect(res.statusCode).toBe(200);
  expect(res.body.result).toBe(true);
  expect(res.body.histories).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        _id: expect.any(String),
        date: expect.any(String),
        note: expect.any(Number),
        performances: expect.any(Array),
        ressenti: expect.any(String),
        workoutName: expect.any(String),
        workoutID: expect.any(String),
      }),
    ]),
  );
});

it("DELETE /histories/:historyID — supprime une entrée d'historique", async () => {
  const res = await request(app)
    .delete(`/histories/${createdHistoryId}`)
    .set('Authorization', `Bearer ${USER_TOKEN}`);

  expect(res.statusCode).toBe(200);
  expect(res.body.result).toBe(true);
  expect(res.body.deletedCount).toBe(1);
});
