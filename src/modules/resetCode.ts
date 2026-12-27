import bcrypt from 'bcrypt';
import crypto from 'crypto';
import { IUserDocument, User } from '../models/user';

const VALIDITY_MS = 15 * 60 * 1000;
// Le parcours normal en utilise 2 : vérification du code, puis changement du mot de passe.
const MAX_ATTEMPTS = 6;

/** Crée un code de 8 caractères valable 15 minutes et enregistre son hash. */
export async function createResetCode(user: IUserDocument): Promise<string> {
  const code = crypto.randomBytes(4).toString('hex');
  user.resetToken = bcrypt.hashSync(code, 10);
  user.resetTokenExpiresAt = new Date(Date.now() + VALIDITY_MS);
  user.resetTokenAttempts = 0;
  await user.save();
  return code;
}

/** Retourne l'utilisateur si le code est bon, non expiré et sous la limite d'essais. */
export async function findUserByResetCode(
  email: unknown,
  code: unknown,
): Promise<IUserDocument | null> {
  if (typeof email !== 'string' || typeof code !== 'string') return null;

  // L'essai est compté avant la comparaison, en une seule opération :
  // des requêtes simultanées ne peuvent pas dépasser la limite.
  const user = await User.findOneAndUpdate(
    {
      email,
      resetTokenExpiresAt: { $gt: new Date() },
      resetTokenAttempts: { $lt: MAX_ATTEMPTS },
    },
    { $inc: { resetTokenAttempts: 1 } },
    { returnDocument: 'after' },
  );
  if (!user?.resetToken) return null;

  const isValid = await bcrypt.compare(code.trim().toLowerCase(), user.resetToken);
  return isValid ? user : null;
}
