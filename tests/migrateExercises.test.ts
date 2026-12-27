import express from 'express';
import fs from 'fs';
import http from 'http';
import { AddressInfo } from 'net';
import os from 'os';
import path from 'path';
import mongoose from 'mongoose';
import { createFakeCloudinary } from '../scripts/demo/fakeCloudinary';
import { restoreExercises } from '../scripts/lib/backup';
import { migrateExercises, MigrationOptions } from '../scripts/lib/migrateExercises';
import { Exercise } from '../src/models/exercise';
import * as db from './helpers/dbSetup';

const COUNT = 100;
const GIF = Buffer.from('GIF89a-contenu-de-test');
const WEBP = Buffer.from('RIFF0000WEBP-contenu-de-test');
const SECRET = 'secret-migration';

const entries = Array.from({ length: COUNT }, (_, index) => ({
  _id: (index + 1).toString(16).padStart(24, '0'),
  name: `Élévation ${index + 1}`,
  muscleGroupe: 'Épaules',
  gif: `assets/epaules/exercice${index + 1}.gif`,
  movement: index % 2 ? 'elevation-laterale' : 'face-pull',
}));

let root: string;
let server: http.Server;
let images: Map<string, Buffer>;
/** Réponse d'erreur à simuler pour un public_id, ou undefined. */
let failWith: (attempt: number) => number | undefined;
let requestCount: number;
let logs: string[];

const run = (options: Partial<MigrationOptions> = {}) =>
  migrateExercises({
    frontendDir: root,
    backupDir: path.join(root, 'backups'),
    apply: true,
    force: false,
    upload: {
      uploadUrl: `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1_1/x/image/upload`,
      retryDelayMs: 1,
    },
    log: (message) => logs.push(message),
    ...options,
  });

const writeEntries = (value: unknown) =>
  fs.writeFileSync(path.join(root, 'docs/groupes-exercices.json'), JSON.stringify(value));
const backups = () =>
  fs.existsSync(path.join(root, 'backups')) ? fs.readdirSync(path.join(root, 'backups')) : [];
const snapshot = () => Exercise.find({}).sort({ _id: 1 }).lean();

beforeAll(async () => {
  await db.connect();
  const fake = createFakeCloudinary();
  images = fake.images;
  const app = express();
  app.use((_req, res, next) => {
    const status = failWith(++requestCount);
    if (status) res.status(status).json({ error: { message: 'panne simulée' } });
    else next();
  });
  app.use(fake.router);
  server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
});

beforeEach(async () => {
  process.env.CLOUDINARY_CLOUD_NAME = 'test-cloud';
  process.env.CLOUDINARY_API_KEY = 'test-key';
  process.env.CLOUDINARY_API_SECRET = SECRET;
  failWith = () => undefined;
  requestCount = 0;
  logs = [];
  images.clear();

  root = fs.mkdtempSync(path.join(os.tmpdir(), 'migration-'));
  fs.mkdirSync(path.join(root, 'docs'));
  fs.mkdirSync(path.join(root, 'assets/epaules'), { recursive: true });
  entries.forEach(({ gif }) => fs.writeFileSync(path.join(root, gif), GIF));
  writeEntries(entries);

  await Exercise.deleteMany({});
  await Exercise.insertMany(
    entries.map(({ _id, name, muscleGroupe }) => ({
      _id,
      name,
      muscleGroupe,
      description: 'intacte',
      image: 'ancienne',
    })),
  );
});

afterEach(() => {
  expect(logs.join('\n')).not.toContain(SECRET);
  fs.rmSync(root, { recursive: true, force: true });
});

afterAll(async () => {
  await new Promise((resolve) => server.close(resolve));
  await db.disconnect();
});

it('la simulation n’écrit et n’envoie rien', async () => {
  const before = await snapshot();
  const report = await run({ apply: false });
  expect(report).toMatchObject({ exitCode: 0, uploaded: 100, movementsSet: 100, problems: [] });
  expect(await snapshot()).toEqual(before);
  expect(requestCount).toBe(0);
  expect(backups()).toEqual([]);
});

it('migre tout, sauvegarde avant, et ne touche que les deux champs', async () => {
  const before = await snapshot();
  const report = await run();
  expect(report).toMatchObject({ exitCode: 0, uploaded: 100, movementsSet: 100, failures: [] });

  const { EJSON } = mongoose.mongo.BSON;
  expect(EJSON.parse(fs.readFileSync(report.backupFile!, 'utf8'))).toEqual(before);

  const after = await snapshot();
  after.forEach(({ imageUrl, movement, ...rest }, index) => {
    const { _id, movement: expected } = entries[index]!;
    expect(rest).toEqual(before[index]);
    expect(movement).toBe(expected);
    expect(imageUrl).toMatch(
      new RegExp(`^https://res.cloudinary.com/test-cloud/image/upload/v\\d+/exercises/${_id}.gif$`),
    );
  });
});

it('une relance ne renvoie rien et garde les modifications du back-office', async () => {
  await run();
  const [first] = entries;
  await Exercise.updateOne({ _id: first!._id }, { name: 'Renommé', movement: 'choisi-a-la-main' });
  fs.rmSync(path.join(root, first!.gif));
  const before = await snapshot();
  requestCount = 0;

  const report = await run();
  expect(report).toMatchObject({ exitCode: 0, uploaded: 0, skipped: 100 });
  expect(requestCount).toBe(0);
  expect(await snapshot()).toEqual(before);
  expect(backups()).toHaveLength(1);
});

it('complète un exercice déjà rempli en partie', async () => {
  const imageUrl = 'https://res.cloudinary.com/test-cloud/image/upload/v1/exercises/a.gif';
  await Exercise.updateOne({ _id: entries[0]!._id }, { imageUrl });
  await Exercise.updateOne({ _id: entries[1]!._id }, { movement: 'a-garder' });

  expect(await run()).toMatchObject({ exitCode: 0, uploaded: 99, movementsSet: 99 });
  const [first, second] = await snapshot();
  expect(first).toMatchObject({ imageUrl, movement: entries[0]!.movement });
  expect(second).toMatchObject({ imageUrl: expect.any(String), movement: 'a-garder' });
});

it('--force renvoie tout et écrase', async () => {
  await run();
  const before = await snapshot();
  await Exercise.updateOne({ _id: entries[0]!._id }, { movement: 'choisi-a-la-main' });
  expect(await run({ force: true })).toMatchObject({ exitCode: 0, uploaded: 100 });
  const after = await snapshot();
  expect(after[0]!.movement).toBe(entries[0]!.movement);
  expect(after[0]!.imageUrl).not.toBe(before[0]!.imageUrl);
  expect(await Exercise.countDocuments()).toBe(COUNT);
});

it('un échec isolé n’arrête pas les autres, puis la relance le reprend seul', async () => {
  failWith = (attempt) => (attempt === 5 ? 400 : undefined);
  const report = await run();
  expect(report).toMatchObject({ exitCode: 1, uploaded: 99 });
  expect(report.failures).toHaveLength(1);
  expect(await Exercise.countDocuments({ imageUrl: { $exists: true } })).toBe(99);

  failWith = () => undefined;
  requestCount = 0;
  expect(await run()).toMatchObject({ exitCode: 0, uploaded: 1, skipped: 99 });
  expect(requestCount).toBe(1);
});

it('réessaie sur une panne passagère, puis abandonne si elle dure', async () => {
  failWith = (attempt) => (attempt <= 3 ? 503 : undefined);
  expect(await run()).toMatchObject({ exitCode: 0, uploaded: 100 });

  failWith = () => 503;
  requestCount = 0;
  expect(await run({ force: true })).toMatchObject({ exitCode: 1, uploaded: 0 });
  expect(requestCount).toBe(COUNT * 4);
});

it('n’écrase pas une modification faite pendant la migration', async () => {
  failWith = () => undefined;
  const update = Exercise.updateOne.bind(Exercise);
  const spy = jest.spyOn(Exercise, 'updateOne').mockImplementationOnce(((
    filter: { _id: unknown },
    change: object,
  ) =>
    update({ _id: filter._id }, { movement: 'pendant' }).then(() =>
      update(filter, change),
    )) as never);
  const report = await run();
  spy.mockRestore();
  expect(report.failures).toHaveLength(1);
  expect(await Exercise.countDocuments({ movement: 'pendant' })).toBe(1);
});

it('le message de reprise tient compte de --force', async () => {
  failWith = (attempt) => (attempt === 1 ? 400 : undefined);
  await run({ force: true });
  expect(logs[logs.length - 1]).toContain('tous les exercices seront renvoyés');
  failWith = (attempt) => (attempt === COUNT + 1 ? 400 : undefined);
  await Exercise.updateOne({ _id: entries[0]!._id }, { $unset: { imageUrl: 1 } });
  await run();
  expect(logs[logs.length - 1]).toContain('seuls les exercices en échec');
});

describe('restauration', () => {
  const restore = (file: string, apply: boolean) =>
    restoreExercises({
      file,
      apply,
      backupDir: path.join(root, 'backups'),
      log: (message) => logs.push(message),
    });

  it('simule, puis remet exactement les exercices sauvegardés et eux seuls', async () => {
    await Exercise.collection.updateOne(
      { name: entries[2]!.name },
      { $set: { date: new Date(0), nombre: 12, decimal: 1.5 } },
    );
    const before = await snapshot();
    const { backupFile } = await run();
    await Exercise.deleteOne({ _id: entries[1]!._id });
    const added = await Exercise.create({ name: 'Ajouté ensuite', muscleGroupe: 'Dos' });
    const migrated = await snapshot();

    expect(await restore(backupFile!, false)).toEqual({ restored: 100, unchanged: 0 });
    expect(await snapshot()).toEqual(migrated);

    const report = await restore(backupFile!, true);
    expect(report).toMatchObject({ restored: 100, unchanged: 0 });
    const after = await snapshot();
    expect(after.filter(({ _id }) => String(_id) !== added.id)).toEqual(before);
    expect(after).toHaveLength(COUNT + 1);

    // La restauration elle-même peut être annulée.
    await restore(report.backupFile!, true);
    expect(await Exercise.countDocuments({ imageUrl: { $exists: true } })).toBe(COUNT - 1);
    expect(await restore(report.backupFile!, true)).toEqual({ restored: 0, unchanged: COUNT });
  });

  it.each(['[]', '{}', '[{"name":"A"}]', '[null]', 'pas du JSON'])('refuse %s', async (content) => {
    const file = path.join(root, 'faux.json');
    fs.writeFileSync(file, content);
    const before = await snapshot();
    await expect(restore(file, true)).rejects.toThrow();
    expect(await snapshot()).toEqual(before);
  });
});

it('--media-dir envoie les WebP', async () => {
  const mediaDir = path.join(root, 'webp');
  fs.mkdirSync(path.join(mediaDir, 'assets/epaules'), { recursive: true });
  expect((await run({ mediaDir })).problems).toHaveLength(COUNT);
  expect(requestCount).toBe(0);

  entries.forEach(({ gif }) =>
    fs.writeFileSync(path.join(mediaDir, gif.replace('.gif', '.webp')), WEBP),
  );
  expect(await run({ mediaDir })).toMatchObject({ exitCode: 0, uploaded: 100 });
  expect([...images.values()].every((image) => image.equals(WEBP))).toBe(true);
  expect(await Exercise.countDocuments({ imageUrl: /\.webp$/ })).toBe(COUNT);
});

describe('s’arrête avant toute écriture', () => {
  const cases: [string, () => unknown][] = [
    ['99 entrées', () => writeEntries(entries.slice(1))],
    ['_id en double', () => writeEntries([entries[0], ...entries.slice(0, 99)])],
    ['movement invalide', () => writeEntries([{ ...entries[0], movement: 'Été' }, ...entries.slice(1)])],
    ['chemin hors assets', () => writeEntries([{ ...entries[0], gif: 'assets/../.env.gif' }, ...entries.slice(1)])],
    ['fichier absent', () => fs.rmSync(path.join(root, entries[0]!.gif))],
    ['faux GIF', () => fs.writeFileSync(path.join(root, entries[0]!.gif), 'texte')],
    ['absent de la base', () => Exercise.deleteOne({ _id: entries[0]!._id })],
    ['nom différent', () => Exercise.updateOne({ _id: entries[0]!._id }, { name: 'Autre' })],
    ['variable absente', () => delete process.env.CLOUDINARY_API_SECRET],
    ['sauvegarde impossible', () => fs.writeFileSync(path.join(root, 'backups'), 'pas un dossier')],
  ];
  it.each(cases)('%s', async (_label, prepare) => {
    await prepare();
    const before = await snapshot();
    const report = await run();
    expect(report.exitCode).toBe(1);
    expect(report.problems.length).toBeGreaterThan(0);
    expect(requestCount).toBe(0);
    expect(await snapshot()).toEqual(before);
  });
});
