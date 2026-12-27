"use strict";

const PLACEHOLDER = "/admin/placeholder.svg";

const byId = (id) => document.getElementById(id);

/** « Épaules » devient « epaules ». */
function removeAccents(text) {
  return text
    .toLowerCase()
    .replace(/œ/g, "oe")
    .replace(/æ/g, "ae")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

/** Aperçu de la normalisation du serveur (src/modules/movement.ts), qui reste la référence. */
function normalizeMovement(text) {
  return removeAccents(text)
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

/** Affiche l'image, ou l'image de repli si l'URL manque ou ne répond pas. */
function showImage(img, url) {
  img.onerror = () => {
    img.onerror = null;
    img.src = PLACEHOLDER;
  };
  img.src = url || PLACEHOLDER;
}
