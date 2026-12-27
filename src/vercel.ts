// Point d'entrée de Vercel (voir vercel.json). En local, c'est bin/www.ts.
// app.ts ne se connecte pas à la base, pour que les tests ne touchent jamais la vraie.
import express from 'express';
import app from './app';
import { TOKEN_OPTIONAL } from './middlewares/requireUser';
import { waitForDatabase } from './middlewares/waitForDatabase';
import { connectDB } from './models/connection';

connectDB();

// Vercel remplace X-Forwarded-For par la vraie adresse du client : req.ip est donc fiable.
app.set('trust proxy', true);
// À retirer une fois la nouvelle version de l'app publiée.
app.enable(TOKEN_OPTIONAL);

const server = express();
server.use(waitForDatabase);
server.use(app);

export default server;
