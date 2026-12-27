import crypto from 'crypto';

export interface CloudinaryConfig {
  cloudName: string;
  apiKey: string;
  apiSecret: string;
}

export const ALLOWED_FORMATS = 'gif,webp';

const UNSIGNED_PARAMS = ['file', 'cloud_name', 'resource_type', 'api_key'];

/** Retourne null si une des trois variables d'environnement manque. */
export function getCloudinaryConfig(): CloudinaryConfig | null {
  const cloudName = process.env.CLOUDINARY_CLOUD_NAME?.trim();
  const apiKey = process.env.CLOUDINARY_API_KEY?.trim();
  const apiSecret = process.env.CLOUDINARY_API_SECRET?.trim();
  if (!cloudName || !apiKey || !apiSecret) return null;
  return { cloudName, apiKey, apiSecret };
}

/** https://cloudinary.com/documentation/authentication_signatures */
export function signParams(params: Record<string, string>, apiSecret: string): string {
  const toSign = Object.keys(params)
    .filter((key) => !UNSIGNED_PARAMS.includes(key))
    .sort()
    .map((key) => `${key}=${params[key]}`)
    .join('&');
  return crypto.createHash('sha1').update(toSign + apiSecret).digest('hex');
}

/**
 * Champs à envoyer à Cloudinary avec `file`. Valables une heure.
 * Sans `canOverwrite`, réutiliser ces champs ne remplace pas l'image : Cloudinary renvoie
 * celle qui existe déjà sous ce `publicId`.
 */
export function createUploadFields(
  config: CloudinaryConfig,
  publicId: string,
  { canOverwrite }: { canOverwrite: boolean },
): Record<string, string> {
  const params = {
    allowed_formats: ALLOWED_FORMATS,
    overwrite: String(canOverwrite),
    public_id: publicId,
    timestamp: Math.floor(Date.now() / 1000).toString(),
  };
  return {
    ...params,
    api_key: config.apiKey,
    signature: signParams(params, config.apiSecret),
  };
}

export function getUploadUrl(config: CloudinaryConfig): string {
  return `https://api.cloudinary.com/v1_1/${encodeURIComponent(config.cloudName)}/image/upload`;
}

/** N'accepte que les GIF et WebP de notre compte Cloudinary, avec leur version (`/v123/`). */
export function isCloudinaryImageUrl(value: string, cloudName: string): boolean {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  // Refuse ce que l'analyse a dû corriger : `..`, antislash, espaces, port par défaut, casse.
  if (url.href !== value) return false;
  if (url.protocol !== 'https:' || url.host !== 'res.cloudinary.com') return false;
  if (url.username || url.password || url.search || url.hash) return false;

  const prefix = `/${cloudName}/image/upload/`;
  if (!url.pathname.startsWith(prefix)) return false;
  return /^v\d+\/[\w\-./]*[\w-]\.(gif|webp)$/i.test(url.pathname.slice(prefix.length));
}
