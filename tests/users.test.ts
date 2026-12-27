import { faker } from "@faker-js/faker";
import bcrypt from "bcrypt";
import request from "supertest";
import app from "../src/app";
import { User } from "../src/models/user";
import * as db from "./helpers/dbSetup";

const USER_TOKEN = "AAAABBBBCCCCDDDDEEEEFFFFGGGGHHHH32";
const USER_EMAIL = "pierre@test.com";
const USER_USERNAME = "pierre";
const USER_PASSWORD = "123";

beforeAll(async () => {
  await db.connect();
  const hash = bcrypt.hashSync(USER_PASSWORD, 10);
  await User.create({
    token: USER_TOKEN,
    email: USER_EMAIL,
    username: USER_USERNAME,
    password: hash,
    sound: "Alarm",
    weight: [],
  });
});

afterAll(async () => {
  await db.disconnect();
});

it("POST /users/addWeight", async () => {
  const res = await request(app)
    .post("/users/addWeight")
    .send({ token: USER_TOKEN, weight: 100, date: new Date() });

  expect(res.statusCode).toBe(200);
  expect(res.body).toEqual(
    expect.objectContaining({
      result: true,
      newWeight: expect.objectContaining({
        weight: 100,
        date: expect.any(String),
      }),
    }),
  );
});

it("PUT /users/changeEmail", async () => {
  const newEmail = "new.pierre@test.com";
  const res = await request(app).put("/users/changeEmail").send({
    email: newEmail,
    password: USER_PASSWORD,
    token: USER_TOKEN,
  });

  expect(res.statusCode).toBe(200);
  expect(res.body).toEqual(expect.objectContaining({ result: true, newEmail }));

  // Restaure l'email original pour ne pas casser les tests suivants
  await User.updateOne({ token: USER_TOKEN }, { email: USER_EMAIL });
});

it("PUT /users/changeSound", async () => {
  const res = await request(app)
    .put("/users/changeSound")
    .send({ token: USER_TOKEN, newSound: "Silencieux" });

  expect(res.statusCode).toBe(200);
  expect(res.body).toEqual(
    expect.objectContaining({ result: true, soundUpdated: "Silencieux" }),
  );
});

it("POST /users/signup — crée un nouvel utilisateur", async () => {
  const res = await request(app).post("/users/signup").send({
    email: faker.internet.email(),
    username: faker.internet.username(),
    password: "password123",
  });

  expect(res.statusCode).toBe(200);
  expect(res.body).toEqual(
    expect.objectContaining({
      result: true,
      userInfos: expect.objectContaining({
        token: expect.any(String),
        email: expect.any(String),
        username: expect.any(String),
        sound: expect.any(String),
        weight: expect.arrayContaining([]),
      }),
    }),
  );
});

it("POST /users/signup — erreur si l'email est déjà utilisé", async () => {
  const res = await request(app).post("/users/signup").send({
    email: USER_EMAIL,
    username: "autre_username",
    password: "123",
  });

  expect(res.statusCode).toBe(200);
  expect(res.body).toEqual({ result: false, error: "Email already used" });
});

it("POST /users/signup — erreur si le username est déjà utilisé", async () => {
  const res = await request(app).post("/users/signup").send({
    email: "autre@test.com",
    username: USER_USERNAME,
    password: "123",
  });

  expect(res.statusCode).toBe(200);
  expect(res.body).toEqual({ result: false, error: "Username already used" });
});

it("POST /users/signin", async () => {
  const res = await request(app)
    .post("/users/signin")
    .send({ email: USER_EMAIL, password: USER_PASSWORD });

  expect(res.statusCode).toBe(200);
  expect(res.body).toEqual({
    result: true,
    userInfos: expect.objectContaining({
      token: USER_TOKEN,
      email: USER_EMAIL,
      username: USER_USERNAME,
      sound: expect.any(String),
      weight: expect.arrayContaining([]),
    }),
  });
});
