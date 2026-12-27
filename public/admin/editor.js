import { AccessError, saveExercise, uploadImage } from "./api.js";
import { byId, normalizeMovement, showImage } from "./utils.js";

const MUSCLE_GROUPS = [
  "Abdominaux",
  "Biceps",
  "Cardio",
  "Dos",
  "Épaules",
  "Fessiers",
  "Ischio",
  "Pectoraux",
  "Quadriceps",
  "Triceps",
];
const MAX_FILE_SIZE = 10 * 1024 * 1024;

const dialog = byId("editor");
const fileInput = byId("field-file");
const inputs = {
  name: byId("field-name"),
  muscleGroupe: byId("field-muscle"),
  movement: byId("field-movement"),
  description: byId("field-description"),
};

let exercise = null; // null pendant une création
let movementCounts = new Map();
let isSaving = false;
let previewUrl = null;
let uploaded = null; // { file, url } : évite de renvoyer l'image si l'enregistrement échoue
let onSaved = () => {};

MUSCLE_GROUPS.forEach((muscle) => inputs.muscleGroupe.append(new Option(muscle, muscle)));

function showError(message, input) {
  byId("editor-error").textContent = message;
  input?.focus();
}

function setSaving(saving) {
  isSaving = saving;
  [...byId("editor-form").elements].forEach((element) => {
    element.disabled = saving;
  });
  byId("editor-submit").textContent = saving ? "Enregistrement…" : "Enregistrer";
  if (!saving) byId("upload").hidden = true;
}

function showProgress(percent) {
  byId("upload").hidden = false;
  byId("upload-progress").value = percent;
  byId("upload-percent").textContent = `${percent} %`;
}

function showPreview(file) {
  if (previewUrl) URL.revokeObjectURL(previewUrl);
  previewUrl = file ? URL.createObjectURL(file) : null;
  showImage(byId("preview"), previewUrl ?? exercise?.imageUrl);
}

function showMovementHint() {
  const movement = normalizeMovement(inputs.movement.value);
  const count = movementCounts.get(movement);
  byId("movement-hint").textContent = !movement
    ? "Relie les exercices interchangeables."
    : count
      ? `${movement} : groupe existant, ${count} exercice${count > 1 ? "s" : ""}`
      : `${movement} : nouveau groupe`;
}

/** Retourne un message d'erreur, ou null si le fichier peut être envoyé. */
async function checkFile(file) {
  const extension = /\.(gif|webp)$/i.exec(file.name)?.[1].toLowerCase();
  if (!extension) return "Choisis un fichier .gif ou .webp.";
  if (file.size > MAX_FILE_SIZE) return "L’image dépasse 10 Mo.";
  const header = String.fromCharCode(...new Uint8Array(await file.slice(0, 12).arrayBuffer()));
  const isValid = extension === "gif" ? header.startsWith("GIF8") : /^RIFF....WEBP$/s.test(header);
  return isValid ? null : `Ce fichier n’est pas une vraie image .${extension}.`;
}

// Un champ de saisie remplace toujours \r\n par \n.
const cleanText = (text = "") => text.replace(/\r\n/g, "\n").trim();

/** Seuls les champs modifiés sont envoyés, pour ne pas écraser le reste. */
function getChangedFields() {
  const fields = {};
  Object.entries(inputs).forEach(([key, input]) => {
    const value = input.value.trim();
    if (value !== cleanText(exercise?.[key])) fields[key] = value;
  });
  return fields;
}

const hasChanges = () => Object.keys(getChangedFields()).length > 0 || fileInput.files.length > 0;

function requestClose() {
  if (isSaving) return;
  if (hasChanges() && !confirm("Abandonner les modifications ?")) return;
  dialog.close();
}

async function save() {
  if (isSaving) return;
  showError("");
  if (!inputs.name.value.trim()) return showError("Indique un nom.", inputs.name);
  if (!inputs.muscleGroupe.value) return showError("Choisis un muscle.", inputs.muscleGroupe);

  const fields = getChangedFields();
  const file = fileInput.files[0];
  if (!file && Object.keys(fields).length === 0) return dialog.close();

  setSaving(true);
  try {
    if (file) {
      if (uploaded?.file !== file) {
        showProgress(0);
        uploaded = { file, url: await uploadImage(file, showProgress) };
      }
      fields.imageUrl = uploaded.url;
    }
    const saved = await saveExercise(exercise?._id, fields);
    dialog.close();
    onSaved(saved);
  } catch (error) {
    if (!(error instanceof AccessError)) showError(error.message);
  } finally {
    setSaving(false);
  }
}

export function openEditor(exerciseToEdit, exercises, handleSaved) {
  exercise = exerciseToEdit;
  onSaved = handleSaved;
  uploaded = null;

  movementCounts = new Map();
  exercises.forEach(({ movement }) => {
    if (movement) movementCounts.set(movement, (movementCounts.get(movement) ?? 0) + 1);
  });
  byId("movements").replaceChildren(
    ...[...movementCounts.keys()].sort().map((movement) => new Option(movement, movement)),
  );

  byId("editor-title").textContent = exercise ? "Modifier l’exercice" : "Nouvel exercice";
  Object.entries(inputs).forEach(([key, input]) => {
    input.value = exercise?.[key] ?? "";
  });
  fileInput.value = "";
  showError("");
  showPreview(null);
  showMovementHint();
  dialog.showModal();
  dialog.scrollTop = 0;
}

export function closeEditor() {
  dialog.close();
}

inputs.movement.addEventListener("input", showMovementHint);

fileInput.addEventListener("change", async () => {
  showError("");
  const file = fileInput.files[0];
  const problem = file ? await checkFile(file) : null;
  if (file !== fileInput.files[0]) return; // Un autre fichier a été choisi entre-temps.
  if (problem) {
    fileInput.value = "";
    showError(problem, fileInput);
  }
  showPreview(fileInput.files[0]);
});

byId("editor-form").addEventListener("submit", (event) => {
  event.preventDefault();
  save();
});
byId("editor-cancel").addEventListener("click", requestClose);
dialog.addEventListener("cancel", (event) => {
  event.preventDefault();
  requestClose();
});
