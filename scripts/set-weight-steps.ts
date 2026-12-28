/**
 * Remplit le pas de charge des exercices avec les valeurs de scripts/weight-steps.json.
 * Sans --apply, le script simule. Un pas déjà renseigné n'est jamais modifié.
 * Le cardio et les exercices au poids du corps n'en ont pas.
 *
 *   npm run set:weight-steps -- [--apply]
 *
 * Avant d'écrire, il sauvegarde la collection dans backups/. Voir restore:exercises.
 */
import 'dotenv/config';
import fs from 'fs';
import path from 'path';
import { parseArgs } from 'util';
import { BACKUP_DIR, log, runCli, runOnDatabase } from './lib/cli';
import { setWeightSteps } from './lib/weightSteps';

runCli(async () => {
  const { values } = parseArgs({ options: { apply: { type: 'boolean', default: false } } });
  const file = path.resolve(__dirname, 'weight-steps.json');
  const entries = JSON.parse(fs.readFileSync(file, 'utf8'));

  return runOnDatabase(values.apply ? 'ÉCRITURE' : 'SIMULATION', async () => {
    const report = await setWeightSteps({ entries, backupDir: BACKUP_DIR, apply: values.apply, log });
    return report.exitCode;
  });
});
