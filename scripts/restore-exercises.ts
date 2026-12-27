/**
 * Remet les exercices dans l'état d'une sauvegarde de backups/. Sans --apply, le script simule.
 * Efface aussi les modifications faites depuis dans le back-office sur ces exercices.
 * Les exercices créés depuis la sauvegarde ne sont pas touchés.
 *
 *   npm run restore:exercises -- backups/exercices-<date>.json [--apply]
 */
import 'dotenv/config';
import path from 'path';
import { parseArgs } from 'util';
import { restoreExercises } from './lib/backup';
import { BACKUP_DIR, log, runCli, runOnDatabase } from './lib/cli';

runCli(async () => {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: { apply: { type: 'boolean', default: false } },
  });
  const [file] = positionals;
  if (!file || positionals.length > 1) throw new Error('Indique un fichier de sauvegarde');

  return runOnDatabase(values.apply ? 'RESTAURATION' : 'SIMULATION', async () => {
    const { apply } = values;
    await restoreExercises({ file: path.resolve(file), backupDir: BACKUP_DIR, apply, log });
    return 0;
  });
});
