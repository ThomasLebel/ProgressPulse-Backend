import { NextFunction, Request, Response } from 'express';
import { ensureConnected } from '../models/connection';

/** Répare une connexion ratée au démarrage, au lieu de laisser l'instance en panne. */
export async function waitForDatabase(
  _req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    await ensureConnected();
  } catch (error) {
    console.error('Base injoignable :', (error as Error).message);
    res.status(503).json({ result: false, error: 'Service momentanément indisponible' });
    return;
  }
  next();
}
