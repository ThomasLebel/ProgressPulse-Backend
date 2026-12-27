import { User } from '../models/user';
import { asyncHandler } from './errors';

const BEARER = /^Bearer ([^\s]{1,200})$/i;

/** Token lu uniquement dans l'en-tête Authorization, droits relus en base à chaque requête. */
export const requireAdmin = asyncHandler(async (req, res, next) => {
  const token = BEARER.exec(req.headers.authorization ?? '')?.[1];
  // lean() : valeur brute de la base. Sans lui, Mongoose convertirait "true" ou 1 en true.
  const user = token
    ? await User.findOne({ token }).select('username isAdmin').lean()
    : null;

  if (!user) {
    res.status(401).json({ result: false, error: 'Connexion requise' });
    return;
  }
  if (user.isAdmin !== true) {
    res.status(403).json({ result: false, error: 'Accès réservé aux administrateurs' });
    return;
  }
  res.locals.adminUsername = user.username;
  next();
});
