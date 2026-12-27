import { Request, Response } from 'express';
import { User } from '../models/user';
import { getBearerToken } from '../modules/bearerToken';
import { asyncHandler } from './errors';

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

/**
 * Filtre Mongo limité aux documents de l'utilisateur : `ownedBy(res, 'user_id')`.
 * Le document d'un autre utilisateur est donc traité comme un document inexistant.
 */
export function ownedBy<Field extends string>(
  res: Response,
  field: Field,
): Record<Field, string> {
  const { userID } = res.locals;
  // Sans ce contrôle, une route qui oublie requireUser agirait sur tous les documents.
  if (!userID) throw new Error('requireUser manquant sur cette route');
  return { [field]: userID } as Record<Field, string>;
}
