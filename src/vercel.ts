// Point d'entrée de Vercel (voir vercel.json). En local, c'est bin/www.ts.
// app.ts ne se connecte pas à la base, pour que les tests ne touchent jamais la vraie.
import app from './app';
import { connectDB } from './models/connection';

connectDB();

export default app;
