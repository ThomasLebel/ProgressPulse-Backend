import fs from 'fs';
import path from 'path';
import mongoose from 'mongoose';
import { Exercise } from '../../src/models/exercise';
import { CloudinaryConfig, getCloudinaryConfig } from '../../src/modules/cloudinary';
import { backupCollection } from './backup';
import { UploadOptions, uploadImage } from './cloudinaryUpload';
import { checkGroupEntries, ExerciseGroupEntry, readGroupEntries } from './exerciseGroups';

export interface MigrationOptions {
  frontendDir: string;
  /** Dossier de fichiers .webp à envoyer à la place des GIF. */
  mediaDir?: string;
  backupDir: string;
  apply: boolean;
  force: boolean;
  expectedCount?: number;
  concurrency?: number;
  upload?: UploadOptions;
  log?: (message: string) => void;
}

export interface MigrationReport {
  problems: string[];
  /** Exercices à modifier (simulation) ou modifiés (écriture). */
  uploaded: number;
  movementsSet: number;
  skipped: number;
  failures: string[];
  backupFile?: string;
  exitCode: 0 | 1;
}

/** Valeurs brutes de la base. */
interface StoredExercise {
  _id: mongoose.Types.ObjectId;
  name?: string;
  muscleGroupe?: string;
  imageUrl?: string;
  movement?: string;
}

interface Task {
  entry: ExerciseGroupEntry;
  stored: StoredExercise;
  /** Absent quand l'exercice a déjà une image à conserver. */
  file?: string;
  setsMovement: boolean;
}

const MAX_FILE_SIZE = 10 * 1024 * 1024;

const sameText = (a?: string, b?: string) => a?.normalize('NFC') === b?.normalize('NFC');

function getMediaFile(entry: ExerciseGroupEntry, options: MigrationOptions): string {
  return options.mediaDir
    ? path.join(options.mediaDir, entry.gif.replace(/\.gif$/, '.webp'))
    : path.join(options.frontendDir, entry.gif);
}

/** Retourne le problème trouvé, ou null si le fichier est bien un GIF ou un WebP envoyable. */
function checkMediaFile(file: string): string | null {
  const stats = fs.statSync(file, { throwIfNoEntry: false });
  if (!stats?.isFile()) return `fichier absent : ${file}`;
  if (stats.size > MAX_FILE_SIZE) return `fichier de plus de 10 Mo : ${file}`;

  const header = Buffer.alloc(12);
  const descriptor = fs.openSync(file, 'r');
  fs.readSync(descriptor, header, 0, 12, 0);
  fs.closeSync(descriptor);
  const isValid = file.endsWith('.webp')
    ? header.toString('latin1', 0, 4) === 'RIFF' && header.toString('latin1', 8, 12) === 'WEBP'
    : header.toString('latin1', 0, 4) === 'GIF8';
  return isValid ? null : `contenu qui ne correspond pas à l'extension : ${file}`;
}

/** Compare le fichier à la base. Un exercice déjà migré n'est plus contrôlé : il a pu être modifié. */
function planTasks(
  entries: ExerciseGroupEntry[],
  storedById: Map<string, StoredExercise>,
  options: MigrationOptions,
): { tasks: Task[]; problems: string[]; skipped: number } {
  const tasks: Task[] = [];
  const problems: string[] = [];
  let skipped = 0;

  for (const entry of entries) {
    const label = `${entry.name} (${entry._id})`;
    const stored = storedById.get(entry._id);
    if (!stored) {
      problems.push(`${label} : absent de la base`);
      continue;
    }
    const needsImage = options.force || !stored.imageUrl;
    const setsMovement = options.force || !stored.movement;
    if (!needsImage && !setsMovement) {
      skipped++;
      continue;
    }

    if (!sameText(stored.name, entry.name)) {
      problems.push(`${label} : la base contient le nom « ${stored.name} »`);
    }
    if (!sameText(stored.muscleGroupe, entry.muscleGroupe)) {
      problems.push(`${label} : la base contient le muscle « ${stored.muscleGroupe} »`);
    }
    const file = needsImage ? getMediaFile(entry, options) : undefined;
    const fileProblem = file ? checkMediaFile(file) : null;
    if (fileProblem) problems.push(`${label} : ${fileProblem}`);
    tasks.push({ entry, stored, file, setsMovement });
  }
  return { tasks, problems, skipped };
}

async function runTask(
  { entry, stored, file, setsMovement }: Task,
  config: CloudinaryConfig,
  upload?: UploadOptions,
): Promise<void> {
  const fields: { imageUrl?: string; movement?: string } = {};
  if (file) {
    const content = await fs.promises.readFile(file);
    const publicId = `exercises/${entry._id}`;
    fields.imageUrl = await uploadImage(config, publicId, path.basename(file), content, upload);
  }
  if (setsMovement) fields.movement = entry.movement;

  // Le filtre reprend les valeurs lues au départ (null = champ absent) : une modification
  // faite entre-temps dans le back-office n'est donc jamais écrasée.
  const result = await Exercise.updateOne(
    { _id: stored._id, imageUrl: stored.imageUrl ?? null, movement: stored.movement ?? null },
    { $set: fields },
  );
  if (result.matchedCount === 0) {
    throw new Error('modifié ou supprimé pendant la migration, relance la simulation');
  }
}

async function runInParallel<T>(
  items: T[],
  concurrency: number,
  work: (item: T) => Promise<void>,
): Promise<void> {
  const queue = [...items];
  const worker = async () => {
    for (let item = queue.shift(); item !== undefined; item = queue.shift()) await work(item);
  };
  await Promise.all(Array.from({ length: concurrency }, worker));
}

/** Suppose la connexion à la base déjà ouverte. N'écrit rien sans `apply`. */
export async function migrateExercises(options: MigrationOptions): Promise<MigrationReport> {
  const { apply, expectedCount = 100, concurrency = 4, log = console.log } = options;
  const report: MigrationReport = {
    problems: [],
    uploaded: 0,
    movementsSet: 0,
    skipped: 0,
    failures: [],
    exitCode: 1,
  };

  const entries = readGroupEntries(options.frontendDir);
  report.problems = checkGroupEntries(entries, expectedCount);
  if (report.problems.length > 0) {
    report.problems.forEach((problem) => log(`PROBLÈME  ${problem}`));
    return report;
  }

  const config = getCloudinaryConfig();
  if (!config) {
    report.problems.push(
      'Variables CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY et CLOUDINARY_API_SECRET incomplètes',
    );
  }

  const storedExercises = await Exercise.find({}).lean<StoredExercise[]>();
  const storedById = new Map(storedExercises.map((item) => [item._id.toString(), item]));
  const plan = planTasks(entries, storedById, options);
  report.problems.push(...plan.problems);
  report.skipped = plan.skipped;

  const listedIds = new Set(entries.map((entry) => entry._id));
  storedExercises
    .filter((item) => !listedIds.has(item._id.toString()))
    .forEach((item) => log(`IGNORÉ    ${item.name} (${item._id}) : en base, absent du fichier`));

  if (!apply) {
    plan.tasks.forEach(({ entry, stored, file, setsMovement }) => {
      const image = file ? `envoyer ${file}` : 'image conservée';
      const movement = setsMovement ? entry.movement : `${stored.movement} (conservé)`;
      log(`À FAIRE   ${entry.name} (${entry._id}) : ${image} ; groupe ${movement}`);
    });
  }
  report.problems.forEach((problem) => log(`PROBLÈME  ${problem}`));

  if (!apply) {
    report.uploaded = plan.tasks.filter((task) => task.file).length;
    report.movementsSet = plan.tasks.filter((task) => task.setsMovement).length;
    report.exitCode = report.problems.length > 0 ? 1 : 0;
    log(
      `\nSIMULATION, rien n'a été écrit : ${report.uploaded} images à envoyer, ` +
        `${report.movementsSet} groupes à remplir, ${report.skipped} exercices déjà faits, ` +
        `${report.problems.length} problème(s).`,
    );
    return report;
  }

  if (report.problems.length > 0 || !config) {
    log('\nARRÊT : corrige les problèmes ci-dessus. Rien n’a été écrit.');
    return report;
  }
  if (plan.tasks.length === 0) {
    log('\nRien à faire : tous les exercices sont déjà migrés.');
    report.exitCode = 0;
    return report;
  }

  try {
    const backup = await backupCollection(options.backupDir);
    report.backupFile = backup.file;
    log(`Sauvegarde de ${backup.count} exercices : ${backup.file}`);
  } catch (error) {
    const problem = `Sauvegarde impossible : ${(error as Error).message}`;
    report.problems.push(problem);
    log(`ARRÊT : ${problem}. Rien n’a été écrit.`);
    return report;
  }

  let done = 0;
  await runInParallel(plan.tasks, concurrency, async (task) => {
    const { entry } = task;
    try {
      await runTask(task, config, options.upload);
      if (task.file) report.uploaded++;
      if (task.setsMovement) report.movementsSet++;
      log(`OK        ${++done}/${plan.tasks.length} ${entry.name} (${entry._id})`);
    } catch (error) {
      const failure = `${entry.name} (${entry._id}) : ${(error as Error).message}`;
      report.failures.push(failure);
      log(`ÉCHEC     ${++done}/${plan.tasks.length} ${failure}`);
    }
  });

  log(
    `\nTERMINÉ : ${report.uploaded} images envoyées, ${report.movementsSet} groupes remplis, ` +
      `${report.skipped} exercices déjà faits, ${report.failures.length} échec(s).`,
  );
  if (report.failures.length > 0) {
    log(
      options.force
        ? 'Relance la même commande : avec --force, tous les exercices seront renvoyés.'
        : 'Relance la même commande : seuls les exercices en échec seront repris.',
    );
  }
  report.exitCode = report.failures.length > 0 ? 1 : 0;
  return report;
}
