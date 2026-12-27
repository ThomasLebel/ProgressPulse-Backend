import { NextFunction, Request, Response } from 'express';
import { User } from '../models/user';
import { getBearerToken } from '../modules/bearerToken';
import { asyncHandler } from './errors';

/** Réglage Express, activé seulement dans vercel.ts le temps de publier la nouvelle app. */
export const TOKEN_OPTIONAL = 'token optional';

/** updateName a toujours reçu le token dans le corps de la requête. */
function getToken(req: Request): string | undefined {
  const { token } = (req.body ?? {}) as { token?: string };
  return getBearerToken(req) ?? token;
}

/** Identifie l'utilisateur par son token. Les routes utilisent ensuite `ownedBy`. */
export const requireUser = asyncHandler(async (req, res, next) => {
  const token = getToken(req);
  const user = token ? await User.findOne({ token }).select('_id').lean() : null;
  if (!user) {
    res.status(401).json({ result: false, error: 'Connexion requise' });
    return;
  }
  res.locals.userID = user._id;
  next();
});

/** Transition : pour les routes où l'ancienne app n'envoie pas de token. */
export function requireUserIfReady(req: Request, res: Response, next: NextFunction): void {
  if (req.app.enabled(TOKEN_OPTIONAL) && req.headers.authorization === undefined) {
    res.locals.anyOwner = true;
    next();
    return;
  }
  requireUser(req, res, next);
}

/**
 * Filtre Mongo limité aux documents de l'utilisateur : `ownedBy(res, 'user_id')`.
 * Le document d'un autre utilisateur est donc traité comme un document inexistant.
 */
export function ownedBy<Field extends string>(
  res: Response,
  field: Field,
): Partial<Record<Field, string>> {
  const { userID, anyOwner } = res.locals;
  if (anyOwner) return {};
  // Sans ce contrôle, une route qui oublie requireUser agirait sur tous les documents.
  if (!userID) throw new Error('requireUser manquant sur cette route');
  return { [field]: userID } as Record<Field, string>;
}
