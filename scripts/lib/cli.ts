import mongoose from 'mongoose';
import path from 'path';

export const BACKUP_DIR = path.resolve(__dirname, '../../backups');

/** Hôte de la chaîne de connexion, sans identifiants ni options. */
function getHost(connectionString: string): string {
  const authority = connectionString.replace(/^[^/]*\/\//, '').split(/[/?]/)[0] ?? '';
  return authority.slice(authority.lastIndexOf('@') + 1);
}

/** Retire les secrets d'un message, au cas où une bibliothèque les y mettrait. */
function redact(message: string): string {
  const connectionString = process.env.CONNECTION_STRING ?? '';
  const password = /\/\/[^:/]*:([^@]*)@/.exec(connectionString)?.[1];
  const secrets = [connectionString, password, process.env.CLOUDINARY_API_SECRET?.trim()];
  return secrets.reduce<string>(
    (text, secret) => (secret ? text.split(secret).join('***') : text),
    message,
  );
}

export const log = (message: string) => console.log(redact(message));

/** Se connecte à la base, affiche la cible pour qu'elle soit vérifiée, puis lance `work`. */
export async function runOnDatabase(mode: string, work: () => Promise<number>): Promise<number> {
  const connectionString = process.env.CONNECTION_STRING;
  if (!connectionString) throw new Error('Variable CONNECTION_STRING absente');

  // autoCreate et autoIndex désactivés : la connexion elle-même ne doit rien écrire.
  await mongoose.connect(connectionString, {
    autoCreate: false,
    autoIndex: false,
    serverSelectionTimeoutMS: 10_000,
  });
  log(`Mode      ${mode}`);
  log(`Base      ${mongoose.connection.name}`);
  log(`Hôte      ${getHost(connectionString)}\n`);
  return work();
}

/** Lance le script, affiche une erreur lisible et fixe le code de sortie. */
export async function runCli(main: () => Promise<number>): Promise<void> {
  try {
    process.exitCode = await main();
  } catch (error) {
    console.error(`ERREUR : ${redact((error as Error).message)}`);
    process.exitCode = 1;
  } finally {
    await mongoose.disconnect();
  }
}
