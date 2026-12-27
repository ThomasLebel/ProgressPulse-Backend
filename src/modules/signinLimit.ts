import crypto from 'crypto';
import { SigninAttempt } from '../models/signinAttempt';

const MINUTE_MS = 60 * 1000;

interface Limit {
  key: string;
  max: number;
  windowMs: number;
}

/**
 * Compteurs en base, partagés par toutes les instances de Vercel.
 * Une seule adresse IP ne peut pas atteindre la limite d'un compte (4 × 20 essais par heure),
 * donc pas bloquer à elle seule la connexion d'un autre utilisateur.
 */
const getLimits = (ip: string, email: string): Limit[] => [
  { key: hashKey('ip', ip), max: 20, windowMs: 15 * MINUTE_MS },
  { key: hashKey('email', email), max: 100, windowMs: 60 * MINUTE_MS },
];

/** Ni adresse IP ni email en clair dans la base. */
function hashKey(type: string, value: string): string {
  return crypto.createHash('sha256').update(`${type}:${value}`).digest('hex');
}

/** Ajoute un essai en une seule opération : des requêtes simultanées sont toutes comptées. */
async function countAttempt({ key, windowMs }: Limit) {
  const now = new Date();
  const isRunning = { $gt: ['$expiresAt', now] };
  return SigninAttempt.findOneAndUpdate(
    { _id: key },
    [
      {
        $set: {
          count: { $cond: [isRunning, { $add: ['$count', 1] }, 1] },
          expiresAt: {
            $cond: [isRunning, '$expiresAt', new Date(now.getTime() + windowMs)],
          },
        },
      },
    ],
    { upsert: true, returnDocument: 'after', updatePipeline: true },
  ).lean();
}

/**
 * À appeler avant de comparer le mot de passe.
 * Retourne 0 si l'essai est permis, sinon le nombre de secondes à attendre.
 */
export async function getSigninWait(ip: string, email: string): Promise<number> {
  // Dans l'ordre : une adresse IP bloquée ne fait plus avancer le compteur du compte.
  for (const limit of getLimits(ip, email)) {
    const attempt = await countAttempt(limit);
    if (attempt && attempt.count > limit.max) {
      return Math.max(1, Math.ceil((attempt.expiresAt.getTime() - Date.now()) / 1000));
    }
  }
  return 0;
}

/** Une connexion réussie ne compte pas. Les échecs précédents, eux, restent comptés. */
export async function forgetSigninAttempt(ip: string, email: string): Promise<void> {
  const keys = getLimits(ip, email).map(({ key }) => key);
  await SigninAttempt.updateMany({ _id: { $in: keys }, count: { $gt: 0 } }, { $inc: { count: -1 } });
}
