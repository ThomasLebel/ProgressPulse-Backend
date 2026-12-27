import mongoose from 'mongoose';

let currentAttempt: Promise<void> | null = null;

async function openConnection(): Promise<void> {
  const { db } = mongoose.connection;
  if (db) {
    // Déjà connecté une fois : le client se reconnecte seul, ce ping le force à vérifier.
    await db.command({ ping: 1 });
    return;
  }
  await mongoose.connect(process.env.CONNECTION_STRING as string, {
    connectTimeoutMS: 2000,
    serverSelectionTimeoutMS: 5000,
  });
}

/** Attend une connexion utilisable. Les appels simultanés partagent la même tentative. */
export async function ensureConnected(): Promise<void> {
  if (mongoose.connection.readyState === mongoose.ConnectionStates.connected) return;
  currentAttempt ??= openConnection().finally(() => {
    currentAttempt = null;
  });
  await currentAttempt;
}

export const connectDB = (): void => {
  ensureConnected()
    .then(() => console.log('Database connected'))
    .catch((error: Error) => console.error('Database connection failed:', error.message));
};
