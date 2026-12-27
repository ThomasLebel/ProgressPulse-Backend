import { NextFunction, Request, Response } from 'express';
import path from 'path';

const ADMIN_DIR = path.join(__dirname, '../../public/admin') + path.sep;

const PAGE_CSP = [
  "default-src 'self'",
  "connect-src 'self' https://api.cloudinary.com",
  "img-src 'self' https://res.cloudinary.com blob: data:",
  "object-src 'none'",
  "frame-ancestors 'none'",
  "base-uri 'none'",
  "form-action 'self'",
].join('; ');

function setCommonHeaders(res: Response): void {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
}

/**
 * Option `setHeaders` d'express.static. Se base sur le fichier servi et non sur l'URL :
 * une adresse détournée (`//admin/`, `/%61dmin/`) reçoit donc les mêmes en-têtes.
 */
export function adminPageHeaders(res: Response, filePath: string): void {
  if (!path.resolve(filePath).startsWith(ADMIN_DIR)) return;
  setCommonHeaders(res);
  res.setHeader('Content-Security-Policy', PAGE_CSP);
}

export function adminApiHeaders(_req: Request, res: Response, next: NextFunction): void {
  setCommonHeaders(res);
  res.setHeader('Cache-Control', 'no-store');
  next();
}
