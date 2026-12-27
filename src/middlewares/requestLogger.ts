import { Request } from 'express';
import logger from 'morgan';

/** Masque le token utilisateur : GET /histories/<token>, GET /usersWorkouts/<token>, ?token=. */
export function maskToken(method: string, url: string): string {
  const masked = url.replace(/([?&][^=&]*token=)[^&]*/gi, '$1***');
  return /^(GET|HEAD)$/i.test(method)
    ? masked.replace(/(histories|usersWorkouts)\/+[^?]+/i, '$1/***')
    : masked;
}

/** Format `dev` de Morgan, avec les tokens masqués. */
export function requestLogger() {
  logger.token<Request>('url', (req) => maskToken(req.method, req.originalUrl));
  return logger('dev');
}
