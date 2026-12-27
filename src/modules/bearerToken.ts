import { Request } from 'express';

const BEARER = /^Bearer ([^\s]{1,200})$/i;

/** Token lu dans l'en-tête `Authorization: Bearer <token>`. */
export function getBearerToken(req: Request): string | undefined {
  return BEARER.exec(req.headers.authorization ?? '')?.[1];
}
