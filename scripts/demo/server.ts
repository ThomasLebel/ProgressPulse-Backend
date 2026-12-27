/**
 * Serveur de démonstration : base en mémoire, faux Cloudinary, images de backups/webp.
 * Tout est perdu à l'arrêt. Aucune donnée réelle n'est lue ni modifiée.
 *
 *   npm run dev:demo -- [dossier du frontend]      (variable PORT facultative)
 */
import './env';
import express from 'express';
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import os from 'os';
import path from 'path';
import app from '../../src/app';
import { BACKUP_DIR } from '../lib/cli';
import { DEFAULT_FRONTEND_DIR } from '../lib/exerciseGroups';
import { createFakeCloudinary, getImageBaseUrl } from './fakeCloudinary';
import { seedDemo } from './seed';

const PORT = Number(process.env.PORT) || 3000;
const frontendDir = path.resolve(process.argv[2] ?? DEFAULT_FRONTEND_DIR);
const imageBaseUrl = getImageBaseUrl();

function getLocalAddresses(): string[] {
  return Object.values(os.networkInterfaces())
    .flatMap((addresses) => addresses ?? [])
    .filter((address) => address.family === 'IPv4' && !address.internal)
    .map((address) => address.address);
}

function createDemoApp() {
  const demo = express();
  const cloudinary = createFakeCloudinary();

  // La base contient de vraies formes d'URL Cloudinary. À la sortie, elles sont remplacées par
  // l'adresse utilisée par le client : localhost sur le PC, IP du réseau sur le téléphone.
  demo.use((req, res, next) => {
    const origin = `http://${req.headers.host}`;
    res.json = (body: unknown) =>
      res.type('json').send(
        JSON.stringify(body)
          .split(imageBaseUrl)
          .join(`${origin}/demo-images/`)
          .split('https://api.cloudinary.com/')
          .join(`${origin}/demo-cloudinary/`),
      );
    next();
  });
  demo.use('/demo-cloudinary', cloudinary.router);
  demo.use('/demo-images/v1/assets', express.static(path.join(BACKUP_DIR, 'webp/assets')));
  demo.get('/demo-images/*', (req, res) => {
    const imagePath = req.path.replace('/demo-images/', '');
    const image = cloudinary.images.get(imagePath);
    if (!image) {
      res.sendStatus(404);
      return;
    }
    res.type(path.extname(imagePath)).send(image);
  });
  demo.use(app);
  return demo;
}

async function main(): Promise<void> {
  const mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri());
  const count = await seedDemo(frontendDir, imageBaseUrl);

  createDemoApp()
    .listen(PORT, () => {
      console.log(`\nDÉMO : base en mémoire, ${count} exercices, rien n'est conservé à l'arrêt.`);
      console.log(`Back-office              http://localhost:${PORT}/admin`);
      getLocalAddresses().forEach((address) => {
        console.log(`EXPO_PUBLIC_SERVER_IP    http://${address}:${PORT}`);
      });
      console.log('Comptes                  scripts/demo/seed.ts\n');
    })
    .on('error', (error) => {
      console.error(`ERREUR : ${error.message}`);
      process.exit(1);
    });
}

main().catch((error: Error) => {
  console.error(`ERREUR : ${error.message}`);
  process.exit(1);
});
