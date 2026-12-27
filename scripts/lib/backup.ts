import fs from 'fs';
import path from 'path';
import mongoose from 'mongoose';
import { Exercise } from '../../src/models/exercise';

type StoredDocument = Record<string, unknown> & { _id: mongoose.Types.ObjectId };

const { EJSON } = mongoose.mongo.BSON;
const toText = (value: unknown) => EJSON.stringify(value, { relaxed: false });

function readBackup(file: string): StoredDocument[] {
  const documents: unknown = EJSON.parse(fs.readFileSync(file, 'utf8'), { relaxed: false });
  if (!Array.isArray(documents)) throw new Error('la sauvegarde doit contenir un tableau');
  return documents;
}

/** Copie toute la collection dans un fichier, puis relit ce fichier pour le vérifier. */
export async function backupCollection(
  backupDir: string,
): Promise<{ file: string; count: number }> {
  const documents = await Exercise.collection.find({}).toArray();
  const date = new Date().toISOString().replace(/[:.]/g, '-');
  const file = path.join(backupDir, `${Exercise.collection.name}-${date}.json`);
  fs.mkdirSync(backupDir, { recursive: true });
  fs.writeFileSync(file, EJSON.stringify(documents, undefined, 2, { relaxed: false }), {
    flag: 'wx',
  });
  if (toText(readBackup(file)) !== toText(documents)) {
    throw new Error('la sauvegarde relue est différente de la base');
  }
  return { file, count: documents.length };
}

export interface RestoreReport {
  /** Exercices différents de la sauvegarde, donc à remettre (simulation) ou remis (écriture). */
  restored: number;
  unchanged: number;
  /** Sauvegarde de l'état d'avant la restauration. */
  backupFile?: string;
}

/**
 * Remet les exercices de la sauvegarde dans leur état d'origine. N'écrit rien sans `apply`.
 * Un exercice créé depuis la sauvegarde n'est ni modifié ni supprimé.
 */
export async function restoreExercises(options: {
  file: string;
  backupDir: string;
  apply: boolean;
  log?: (message: string) => void;
}): Promise<RestoreReport> {
  const { file, backupDir, apply, log = console.log } = options;
  const saved = readBackup(file);
  const isValid = saved.every(
    (document) =>
      document?._id instanceof mongoose.Types.ObjectId &&
      typeof document.name === 'string' &&
      typeof document.muscleGroupe === 'string',
  );
  if (saved.length === 0 || !isValid) {
    throw new Error('ce fichier n’est pas une sauvegarde d’exercices');
  }

  const current = await Exercise.collection.find({}).toArray();
  const currentById = new Map(current.map((document) => [String(document._id), toText(document)]));
  const changed = saved.filter(
    (document) => currentById.get(String(document._id)) !== toText(document),
  );
  changed.forEach(({ _id, name }) => {
    const action = currentById.has(String(_id)) ? 'remettre' : 'recréer';
    log(`À FAIRE   ${action} ${name} (${_id})`);
  });

  const report: RestoreReport = {
    restored: changed.length,
    unchanged: saved.length - changed.length,
  };
  if (apply && changed.length > 0) {
    report.backupFile = (await backupCollection(backupDir)).file;
    log(`État actuel sauvegardé : ${report.backupFile}`);
    await Exercise.collection.bulkWrite(
      changed.map((document) => ({
        replaceOne: { filter: { _id: document._id }, replacement: document, upsert: true },
      })),
    );
  }
  log(
    `\n${apply ? 'TERMINÉ' : 'SIMULATION, rien n’a été écrit'} : ${report.restored} exercices ` +
      `${apply ? 'remis' : 'à remettre'}, ${report.unchanged} déjà identiques.`,
  );
  return report;
}
