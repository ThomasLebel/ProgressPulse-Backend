import fs from 'fs';
import path from 'path';
import { MUSCLE_GROUPS } from '../../src/modules/exerciseInput';
import { MOVEMENT_PATTERN } from '../../src/modules/movement';

/** Une entrée de docs/groupes-exercices.json, dans le dépôt frontend. */
export interface ExerciseGroupEntry {
  _id: string;
  name: string;
  muscleGroupe: string;
  gif: string;
  movement: string;
}

export const DEFAULT_FRONTEND_DIR = path.resolve(__dirname, '../../../frontend-progressPulse');

const GIF_PATH = /^assets\/(?!.*\.\.)[^\\:]+\.gif$/;

/** Lit le fichier de classement. Lève une erreur s'il est absent ou n'est pas un tableau. */
export function readGroupEntries(frontendDir: string): ExerciseGroupEntry[] {
  const file = path.join(frontendDir, 'docs/groupes-exercices.json');
  const entries: unknown = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (!Array.isArray(entries)) throw new Error(`${file} doit contenir un tableau`);
  return entries as ExerciseGroupEntry[];
}

/** Contrôle le fichier seul, sans base ni disque. Retourne les problèmes trouvés. */
export function checkGroupEntries(
  entries: ExerciseGroupEntry[],
  expectedCount: number,
): string[] {
  const problems: string[] = [];
  if (entries.length !== expectedCount) {
    problems.push(`${entries.length} entrées dans le fichier au lieu de ${expectedCount}`);
  }
  const seenIds = new Set<string>();
  const seenGifs = new Set<string>();
  entries.forEach((entry, index) => {
    const label = `Entrée ${index + 1} (${entry?.name ?? 'sans nom'})`;
    const values = [entry?._id, entry?.name, entry?.muscleGroupe, entry?.gif, entry?.movement];
    if (values.some((value) => typeof value !== 'string' || !value)) {
      problems.push(`${label} : champ manquant ou qui n'est pas un texte`);
      return;
    }
    if (!/^[0-9a-f]{24}$/.test(entry._id)) problems.push(`${label} : _id invalide`);
    if (seenIds.has(entry._id)) problems.push(`${label} : _id en double`);
    if (seenGifs.has(entry.gif)) problems.push(`${label} : GIF déjà utilisé par une autre entrée`);
    if (!MUSCLE_GROUPS.includes(entry.muscleGroupe)) problems.push(`${label} : muscle inconnu`);
    if (!MOVEMENT_PATTERN.test(entry.movement)) {
      problems.push(`${label} : movement invalide « ${entry.movement} »`);
    }
    if (!GIF_PATH.test(entry.gif)) problems.push(`${label} : chemin du GIF invalide`);
    seenIds.add(entry._id);
    seenGifs.add(entry.gif);
  });
  return problems;
}
