/**
 * Envoie les images des exercices à Cloudinary, puis remplit `imageUrl` et `movement`.
 * Sans --apply, le script simule et n'écrit rien.
 *
 *   npm run migrate:exercises -- [dossier du frontend] [--media-dir <dossier>] [--force] [--apply]
 *
 * Avant d'écrire, il sauvegarde la collection dans backups/. Pour revenir à cette sauvegarde
 * (là aussi, simulation sans --apply) :
 *
 *   npm run restore:exercises -- backups/exercices-<date>.json [--apply]
 */
import 'dotenv/config';
import path from 'path';
import { parseArgs } from 'util';
import { BACKUP_DIR, log, runCli, runOnDatabase } from './lib/cli';
import { DEFAULT_FRONTEND_DIR } from './lib/exerciseGroups';
import { migrateExercises } from './lib/migrateExercises';

runCli(async () => {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      apply: { type: 'boolean', default: false },
      force: { type: 'boolean', default: false },
      'media-dir': { type: 'string' },
    },
  });
  if (positionals.length > 1) throw new Error('Un seul dossier de frontend est attendu');

  const mode =
    (values.apply ? 'ÉCRITURE' : 'SIMULATION') +
    (values.force ? ' (--force : écrase les valeurs existantes)' : '');
  return runOnDatabase(mode, async () => {
    const report = await migrateExercises({
      frontendDir: path.resolve(positionals[0] ?? DEFAULT_FRONTEND_DIR),
      mediaDir: values['media-dir'] && path.resolve(values['media-dir']),
      backupDir: BACKUP_DIR,
      apply: values.apply,
      force: values.force,
      log,
    });
    return report.exitCode;
  });
});
