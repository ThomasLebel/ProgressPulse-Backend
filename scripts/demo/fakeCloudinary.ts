import express, { Request, Response } from 'express';
import { getCloudinaryConfig, signParams } from '../../src/modules/cloudinary';

/** Adresse publique des images du compte Cloudinary configuré. */
export function getImageBaseUrl(): string {
  return `https://res.cloudinary.com/${getCloudinaryConfig()?.cloudName}/image/upload/`;
}

async function readForm(req: Request): Promise<FormData> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(chunk as Buffer);
  const headers = { 'content-type': req.headers['content-type'] ?? '' };
  return new globalThis.Response(new Uint8Array(Buffer.concat(chunks)), { headers }).formData();
}

/**
 * Imite l'envoi et la lecture d'images de Cloudinary, en mémoire et sans réseau.
 * Vérifie la signature comme le vrai service. Utilisé par la démo et par les tests.
 */
export function createFakeCloudinary() {
  const router = express.Router();
  const images = new Map<string, Buffer>();
  let version = 1000;

  router.post('/v1_1/:cloud/image/upload', async (req: Request, res: Response) => {
    try {
      const form = await readForm(req);
      const file = form.get('file');
      const fields: Record<string, string> = {};
      form.forEach((value, key) => {
        if (typeof value === 'string') fields[key] = value;
      });
      const { signature, ...params } = fields;
      const secret = getCloudinaryConfig()?.apiSecret ?? '';
      if (signature !== signParams(params, secret)) {
        res.status(401).json({ error: { message: 'Invalid Signature' } });
        return;
      }
      if (!file || typeof file === 'string') {
        res.status(400).json({ error: { message: 'Missing required parameter - file' } });
        return;
      }
      const extension = file.name.toLowerCase().endsWith('.webp') ? 'webp' : 'gif';
      const imagePath = `v${++version}/${params.public_id}.${extension}`;
      images.set(imagePath, Buffer.from(await file.arrayBuffer()));
      // send() et non json() : la démo réécrit les réponses json().
      res.type('json').send(JSON.stringify({ secure_url: getImageBaseUrl() + imagePath }));
    } catch (error) {
      res.status(400).json({ error: { message: (error as Error).message } });
    }
  });

  return { router, images };
}
