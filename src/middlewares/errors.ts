import { NextFunction, Request, RequestHandler, Response } from 'express';
import mongoose from 'mongoose';

/** Express 4 n'attrape pas les promesses rejetées : on les transmet au gestionnaire d'erreurs. */
export function asyncHandler(
  handler: (req: Request, res: Response, next: NextFunction) => Promise<void>,
): RequestHandler {
  return (req, res, next) => {
    handler(req, res, next).catch(next);
  };
}

export function adminNotFound(_req: Request, res: Response): void {
  res.status(404).json({ result: false, error: 'Route inconnue' });
}

const CLIENT_ERRORS: Record<number, string> = {
  400: 'Requête invalide',
  413: 'Requête trop volumineuse',
  415: 'Format de requête non pris en charge',
};

function getStatus(error: unknown): number {
  // Identifiant, date ou nombre invalide envoyé par le client.
  const { CastError, ValidationError } = mongoose.Error;
  if (error instanceof CastError || error instanceof ValidationError) return 400;

  const status = (error as { status?: unknown } | null)?.status;
  return typeof status === 'number' && CLIENT_ERRORS[status] ? status : 500;
}

/** Dernier middleware de l'application : répond en JSON, sans détail interne. */
export function errorHandler(
  error: unknown,
  _req: Request,
  res: Response,
  next: NextFunction,
): void {
  if (res.headersSent) {
    next(error);
    return;
  }
  const status = getStatus(error);
  if (status === 500) {
    // Seulement la trace : les autres propriétés peuvent contenir des données d'utilisateurs.
    console.error('Erreur serveur :', error instanceof Error ? error.stack : typeof error);
  }
  res
    .status(status)
    .json({ result: false, error: CLIENT_ERRORS[status] ?? 'Erreur interne du serveur' });
}
