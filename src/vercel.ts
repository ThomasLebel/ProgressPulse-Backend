// Point d'entrée de Vercel (voir vercel.json). En local, c'est bin/www.ts.
// app.ts ne se connecte pas à la base, pour que les tests ne touchent jamais la vraie.
import express from 'express';
import app from './app';
import { waitForDatabase } from './middlewares/waitForDatabase';
import { connectDB } from './models/connection';

connectDB();

const server = express();
server.use(waitForDatabase);
server.use(app);

export default server;
