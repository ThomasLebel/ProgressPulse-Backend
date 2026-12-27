import {
  CloudinaryConfig,
  createUploadFields,
  getUploadUrl,
  isCloudinaryImageUrl,
} from '../../src/modules/cloudinary';

export interface UploadOptions {
  /** Remplace l'adresse de Cloudinary, pour les tests. */
  uploadUrl?: string;
  attempts?: number;
  retryDelayMs?: number;
}

class RetryableError extends Error {}

async function sendOnce(
  config: CloudinaryConfig,
  publicId: string,
  fileName: string,
  content: Buffer,
  uploadUrl: string,
): Promise<string> {
  const form = new FormData();
  // publicId fixe : une relance doit pouvoir remplacer l'image déjà envoyée.
  const fields = createUploadFields(config, publicId, { canOverwrite: true });
  Object.entries(fields).forEach(([key, value]) => form.append(key, value));
  form.append('file', new Blob([new Uint8Array(content)]), fileName);

  let status: number;
  let text: string;
  try {
    const response = await fetch(uploadUrl, {
      method: 'POST',
      body: form,
      signal: AbortSignal.timeout(120_000),
    });
    status = response.status;
    text = await response.text();
  } catch (error) {
    throw new RetryableError(`réseau : ${(error as Error).message}`);
  }

  let body: { secure_url?: unknown; error?: { message?: unknown } } = {};
  try {
    body = JSON.parse(text) ?? {};
  } catch {
    // Réponse qui n'est pas du JSON : le code HTTP suffit au message d'erreur.
  }
  if (status < 200 || status >= 300) {
    const message = `Cloudinary ${status} : ${String(body.error?.message ?? 'sans détail')}`;
    const isTemporary = status >= 500 || status === 420 || status === 429;
    throw isTemporary ? new RetryableError(message) : new Error(message);
  }
  if (
    typeof body.secure_url !== 'string' ||
    !isCloudinaryImageUrl(body.secure_url, config.cloudName)
  ) {
    throw new Error('Cloudinary a répondu sans URL d’image valide');
  }
  return body.secure_url;
}

/** Envoie un fichier, avec de nouvelles tentatives sur erreur passagère. Retourne son URL. */
export async function uploadImage(
  config: CloudinaryConfig,
  publicId: string,
  fileName: string,
  content: Buffer,
  { uploadUrl = getUploadUrl(config), attempts = 4, retryDelayMs = 1000 }: UploadOptions = {},
): Promise<string> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await sendOnce(config, publicId, fileName, content, uploadUrl);
    } catch (error) {
      if (!(error instanceof RetryableError) || attempt >= attempts) throw error;
      await new Promise((resolve) => setTimeout(resolve, retryDelayMs * 2 ** (attempt - 1)));
    }
  }
}
