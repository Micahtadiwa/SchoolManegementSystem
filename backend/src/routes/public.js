import { Router } from 'express';
import { getPublicBranding, getPublicImage } from '../services/publicBranding.js';

/** Signed-out reads: a school's sign-in page branding and its branding images. */
export const publicRouter = Router();

publicRouter.get('/schools/:code/branding', async (req, res) => {
  res.set('Cache-Control', 'no-cache');
  res.json({ branding: await getPublicBranding(req.params.code) });
});

publicRouter.get('/schools/:code/images/:kind', async (req, res) => {
  const img = await getPublicImage(req.params.code, req.params.kind);
  const etag = `"${img.updatedAt.getTime().toString(36)}"`;

  res.set({
    // Shown by the web app on another origin (helmet's default is same-origin).
    'Cross-Origin-Resource-Policy': 'cross-origin',
    // Image paths carry ?v=<updatedAt>, so a versioned URL never changes.
    'Cache-Control': req.query.v ? 'public, max-age=31536000, immutable' : 'public, max-age=300',
    'Content-Security-Policy': "default-src 'none'",
    ETag: etag,
  });
  if (req.get('If-None-Match') === etag) return res.status(304).end();
  res.type(img.mimeType).send(img.data);
});
