import { Exercise } from '../../src/models/exercise';
import { isWeightStep } from '../../src/modules/weightStep';
import { backupCollection } from './backup';

export interface WeightStepEntry {
  _id: string;
  name: string;
  muscleGroupe: string;
  weightStep: number;
}

export interface WeightStepReport {
  problems: string[];
  /** Exercices à remplir (simulation) ou remplis (écriture). */
  updated: number;
  /** Pas déjà renseigné, gardé tel quel. */
  skipped: number;
  backupFile?: string;
  exitCode: 0 | 1;
}

const sameText = (a?: string, b?: string) => a?.normalize('NFC') === b?.normalize('NFC');

/** Remplit le pas de charge des exercices qui n'en ont pas. N'écrit rien sans `apply`. */
export async function setWeightSteps(options: {
  entries: WeightStepEntry[];
  backupDir: string;
  apply: boolean;
  log?: (message: string) => void;
}): Promise<WeightStepReport> {
  const { entries, backupDir, apply, log = console.log } = options;
  const report: WeightStepReport = { problems: [], updated: 0, skipped: 0, exitCode: 1 };
  const stored = new Map((await Exercise.find({}).lean()).map((item) => [String(item._id), item]));

  const toUpdate = entries.filter((entry) => {
    const label = `${entry.name} (${entry._id})`;
    const exercise = stored.get(entry._id);
    if (!exercise) {
      report.problems.push(`${label} : absent de la base`);
    } else if (exercise.weightStep) {
      report.skipped++;
    } else if (!isWeightStep(entry.weightStep)) {
      report.problems.push(`${label} : pas invalide « ${entry.weightStep} »`);
    } else if (
      !sameText(exercise.name, entry.name) ||
      !sameText(exercise.muscleGroupe, entry.muscleGroupe)
    ) {
      const { name, muscleGroupe } = exercise;
      report.problems.push(`${label} : la base contient « ${name} », ${muscleGroupe}`);
    } else {
      return true;
    }
    return false;
  });
  toUpdate.forEach(({ name, _id, weightStep }) => log(`À FAIRE   ${name} (${_id}) : ${weightStep} kg`));
  report.problems.forEach((problem) => log(`PROBLÈME  ${problem}`));

  if (report.problems.length > 0) {
    log('\nARRÊT : corrige les problèmes ci-dessus. Rien n’a été écrit.');
    return report;
  }
  if (apply && toUpdate.length > 0) {
    report.backupFile = (await backupCollection(backupDir)).file;
    log(`Sauvegarde : ${report.backupFile}`);
    // null = champ absent : un pas ajouté entre-temps dans le back-office n'est pas écrasé.
    const result = await Exercise.bulkWrite(
      toUpdate.map(({ _id, weightStep }) => ({
        updateOne: { filter: { _id, weightStep: null }, update: { $set: { weightStep } } },
      })),
    );
    report.updated = result.modifiedCount;
  } else {
    report.updated = toUpdate.length;
  }
  report.exitCode = 0;
  log(
    `\n${apply ? 'TERMINÉ' : 'SIMULATION, rien n’a été écrit'} : ${report.updated} pas ` +
      `${apply ? 'remplis' : 'à remplir'}, ${report.skipped} déjà renseignés.`,
  );
  return report;
}
