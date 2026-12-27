const TOKEN_KEY = "adminToken";

/** Session refusée par le serveur (401 ou 403). */
export class AccessError extends Error {}

let onAccessLost = () => {};

export function setAccessLostHandler(handler) {
  onAccessLost = handler;
}

export const hasSession = () => sessionStorage.getItem(TOKEN_KEY) !== null;
export const clearSession = () => sessionStorage.removeItem(TOKEN_KEY);

async function request(path, options = {}) {
  let response;
  try {
    response = await fetch(path, { cache: "no-store", ...options });
  } catch {
    throw new Error("Serveur injoignable. Vérifie ta connexion.");
  }
  const body = await response.json().catch(() => null);

  if (response.status === 401 || response.status === 403) {
    throw new AccessError(
      response.status === 401
        ? "Session expirée ou invalide. Reconnecte-toi."
        : "Ce compte n’a pas accès au back-office.",
    );
  }
  if (!response.ok || !body?.result) {
    throw new Error(body?.error || `Erreur du serveur (${response.status}).`);
  }
  return body;
}

async function adminRequest(path, method = "GET", data, token = sessionStorage.getItem(TOKEN_KEY)) {
  try {
    return await request(`/admin/api${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        ...(data && { "Content-Type": "application/json" }),
      },
      body: data && JSON.stringify(data),
    });
  } catch (error) {
    // Une réponse tardive de l'ancienne session ne doit pas fermer la nouvelle.
    if (error instanceof AccessError && token === sessionStorage.getItem(TOKEN_KEY)) {
      onAccessLost(error.message);
    }
    throw error;
  }
}

/** Le token n'est gardé que si le compte est bien administrateur. */
export async function signIn(email, password) {
  const response = await request("/users/signin", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  }).catch((error) => {
    if (error.message === "User not found or wrong password") {
      throw new Error("Email ou mot de passe incorrect.");
    }
    throw error;
  });
  const { token } = response.userInfos;
  const { username } = await adminRequest("/me", "GET", undefined, token);
  sessionStorage.setItem(TOKEN_KEY, token);
  return username;
}

export async function getUsername() {
  return (await adminRequest("/me")).username;
}

export async function getExercises() {
  return (await request("/exercises")).data;
}

export async function saveExercise(id, fields) {
  const body = id
    ? await adminRequest(`/exercises/${id}`, "PUT", fields)
    : await adminRequest("/exercises", "POST", fields);
  return body.exercise;
}

/** Envoie le fichier directement à Cloudinary et retourne son URL. */
export async function uploadImage(file, onProgress) {
  const { uploadUrl, fields } = await adminRequest("/upload-signature", "POST");
  const form = new FormData();
  Object.entries(fields).forEach(([key, value]) => form.append(key, value));
  form.append("file", file);

  // XMLHttpRequest et non fetch, qui ne donne pas la progression d'un envoi.
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", uploadUrl);
    xhr.responseType = "json";
    xhr.timeout = 5 * 60 * 1000;
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) onProgress(Math.round((event.loaded / event.total) * 100));
    };
    xhr.onload = () => {
      if (xhr.status === 200 && xhr.response?.secure_url) {
        resolve(xhr.response.secure_url);
      } else {
        const detail = xhr.response?.error?.message ?? `code ${xhr.status}`;
        reject(new Error(`Cloudinary a refusé l’image : ${detail}`));
      }
    };
    xhr.onerror = () => reject(new Error("L’envoi de l’image a échoué. Réessaie."));
    xhr.ontimeout = () => reject(new Error("L’envoi de l’image a pris trop de temps. Réessaie."));
    xhr.send(form);
  });
}
