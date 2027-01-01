import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {
  DEFAULT_OG_IMAGE_PATH,
  decodeSafePhotoDataUrl,
  fetchPublicMemorialViaRest,
  getQueryParam,
  isSafeHttpsImageUrl,
  isValidSadaqahId,
  resolveSafeOrigin,
  type ApiRequest,
  type ApiResponse,
} from './_shared.js';

let cachedFallbackPng: Buffer | null = null;

async function sendDefaultOgFallback(res: ApiResponse, origin: string): Promise<void> {
  if (!cachedFallbackPng) {
    try {
      cachedFallbackPng = await readFile(join(process.cwd(), 'public', 'og-default.png'));
    } catch {
      cachedFallbackPng = null;
    }
  }

  if (cachedFallbackPng && cachedFallbackPng.length > 0) {
    res.statusCode = 200;
    res.setHeader('Content-Type', 'image/png');
    res.setHeader('Content-Length', String(cachedFallbackPng.length));
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'public, max-age=3600, s-maxage=86400');
    res.end(cachedFallbackPng);
    return;
  }

  res.statusCode = 302;
  res.setHeader('Location', `${origin}${DEFAULT_OG_IMAGE_PATH}`);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'public, max-age=300, s-maxage=3600');
  res.end();
}

export default async function handler(req: ApiRequest, res: ApiResponse): Promise<void> {
  const origin = resolveSafeOrigin(req);
  const type = getQueryParam(req, 'type').trim();
  const id = getQueryParam(req, 'id').trim();

  if (type !== 'sadaqah' || !isValidSadaqahId(id)) {
    await sendDefaultOgFallback(res, origin);
    return;
  }

  const doc = await fetchPublicMemorialViaRest(id, 4000);
  if (!doc) {
    await sendDefaultOgFallback(res, origin);
    return;
  }

  if (doc.photoUrl && isSafeHttpsImageUrl(doc.photoUrl)) {
    res.statusCode = 302;
    res.setHeader('Location', doc.photoUrl);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'public, max-age=3600, s-maxage=86400');
    res.end();
    return;
  }

  if (doc.photoDataUrl) {
    const decoded = decodeSafePhotoDataUrl(doc.photoDataUrl, 350 * 1024);
    if (decoded) {
      res.statusCode = 200;
      res.setHeader('Content-Type', decoded.mime);
      res.setHeader('Content-Length', String(decoded.buffer.length));
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cache-Control', 'public, max-age=3600, s-maxage=86400');
      res.end(decoded.buffer);
      return;
    }
  }

  await sendDefaultOgFallback(res, origin);
}
