import {
  AccessError,
  clearSession,
  getExercises,
  getUsername,
  hasSession,
  setAccessLostHandler,
  signIn,
} from "./api.js";
import { closeEditor, openEditor } from "./editor.js";
import { byId, removeAccents, showImage } from "./utils.js";

const searchInput = byId("search");
const list = byId("exercises");
let exercises = [];

function showLogin(message = "") {
  clearSession();
  closeEditor();
  exercises = [];
  list.replaceChildren();
  byId("app-view").hidden = true;
  byId("login-view").hidden = false;
  byId("login-password").value = "";
  byId("login-error").textContent = message;
  byId("login-email").focus();
}

function createElement(tag, className, text) {
  const element = document.createElement(tag);
  element.className = className;
  element.textContent = text;
  return element;
}

function createItem(exercise) {
  const image = document.createElement("img");
  image.loading = "lazy";
  image.decoding = "async";
  image.width = 72;
  image.height = 72;
  image.alt = "";
  showImage(image, exercise.imageUrl);

  const text = createElement("span", "exercise-text", "");
  const movementClass = exercise.movement ? "" : " missing";
  text.append(
    createElement("span", "exercise-name", exercise.name ?? "Sans nom"),
    createElement("span", "muted", exercise.muscleGroupe ?? "Sans muscle"),
    createElement(
      "span",
      `exercise-movement${movementClass}`,
      exercise.movement ?? "Sans groupe",
    ),
  );

  const button = createElement("button", "exercise", "");
  button.type = "button";
  button.dataset.id = exercise._id;
  button.append(image, text);
  button.addEventListener("click", () => openEditor(exercise, exercises, handleSaved));

  const item = document.createElement("li");
  item.append(button);
  return item;
}

function matches(exercise, words) {
  const { name = "", muscleGroupe = "", movement = "" } = exercise;
  const text = removeAccents(`${name} ${muscleGroupe} ${movement} ${movement.replace(/-/g, " ")}`);
  return words.every((word) => text.includes(word));
}

function renderList() {
  const words = removeAccents(searchInput.value).split(/\s+/).filter(Boolean);
  const visible = exercises.filter((exercise) => matches(exercise, words));
  list.replaceChildren(...visible.map(createItem));
  byId("status").textContent =
    visible.length === 0
      ? "Aucun exercice trouvé."
      : `${visible.length} exercice${visible.length > 1 ? "s" : ""}`;
}

function sortExercises() {
  exercises.sort(
    (a, b) =>
      (a.name ?? "").localeCompare(b.name ?? "", "fr") ||
      (a.muscleGroupe ?? "").localeCompare(b.muscleGroupe ?? "", "fr") ||
      a._id.localeCompare(b._id),
  );
}

function handleSaved(saved) {
  exercises = [...exercises.filter(({ _id }) => _id !== saved._id), saved];
  sortExercises();
  renderList();
  const button = list.querySelector(`[data-id="${CSS.escape(saved._id)}"]`);
  byId("status").textContent = button
    ? `« ${saved.name} » est enregistré.`
    : `« ${saved.name} » est enregistré, mais masqué par la recherche.`;
  button?.focus();
}

async function showExercises(username) {
  byId("login-view").hidden = true;
  byId("app-view").hidden = false;
  byId("username").textContent = username;
  byId("create").disabled = true;
  byId("retry").hidden = true;
  byId("status").textContent = "Chargement…";
  exercises = await getExercises();
  sortExercises();
  renderList();
  byId("create").disabled = false;
}

/** Reprend la session de l'onglet. Une panne réseau ne déconnecte pas. */
async function restoreSession() {
  byId("retry").hidden = true;
  try {
    await showExercises(await getUsername());
  } catch (error) {
    if (error instanceof AccessError) return; // Déjà traité par setAccessLostHandler.
    byId("app-view").hidden = false;
    byId("create").disabled = true;
    byId("status").textContent = error.message;
    byId("retry").hidden = false;
  }
}

setAccessLostHandler(showLogin);
searchInput.addEventListener("input", renderList);
byId("create").addEventListener("click", () => openEditor(null, exercises, handleSaved));
byId("retry").addEventListener("click", restoreSession);
byId("logout").addEventListener("click", () => showLogin());

byId("login-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const button = byId("login-submit");
  if (button.disabled) return;
  button.disabled = true;
  byId("login-error").textContent = "";
  let username;
  try {
    username = await signIn(byId("login-email").value.trim(), byId("login-password").value);
    byId("login-password").value = "";
  } catch (error) {
    byId("login-error").textContent = error.message;
    return;
  } finally {
    button.disabled = false;
  }
  searchInput.value = "";
  await showExercises(username).catch((error) => {
    byId("status").textContent = error.message;
    byId("retry").hidden = false;
  });
});

if (hasSession()) restoreSession();
else showLogin();
