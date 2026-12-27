/**
 * DÉMO UNIQUEMENT. Ces comptes n'existent que dans la base en mémoire de `npm run dev:demo`.
 * Ne jamais les créer dans une vraie base.
 */
import bcrypt from 'bcrypt';
import path from 'path';
import { Exercise } from '../../src/models/exercise';
import { User } from '../../src/models/user';
import { readGroupEntries } from '../lib/exerciseGroups';

export const DEMO_ADMIN = {
  email: 'admin@demo.test',
  password: 'demo-admin',
  username: 'admin-demo',
  // Fixe : l'app garde sa session quand la démo redémarre.
  token: 'demo-admin-token',
};

export const DEMO_USER = {
  email: 'user@demo.test',
  password: 'demo-user',
  username: 'user-demo',
  token: 'demo-user-token',
};

export async function seedDemo(frontendDir: string, imageBaseUrl: string): Promise<number> {
  await User.create([
    { ...DEMO_ADMIN, password: bcrypt.hashSync(DEMO_ADMIN.password, 10), isAdmin: true },
    { ...DEMO_USER, password: bcrypt.hashSync(DEMO_USER.password, 10) },
  ]);

  const entries = readGroupEntries(frontendDir);
  await Exercise.insertMany(
    entries.map(({ _id, name, muscleGroupe, gif, movement }) => ({
      _id,
      name,
      muscleGroupe,
      movement,
      description: `Description de démonstration pour « ${name} ».`,
      image: path.basename(gif, '.gif'),
      imageUrl: `${imageBaseUrl}v1/${gif.replace(/\.gif$/, '.webp')}`,
    })),
  );
  return entries.length;
}
