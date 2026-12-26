import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import express, { Router } from 'express';

const builtWebsite = fileURLToPath(new URL('../../client/dist', import.meta.url));

// The built website. Every page address gets index.html, so a refresh or a shared link works.
export function website(folder = builtWebsite) {
  const router = Router();
  router.use(express.static(folder, {
    index: false,
    // Names in assets/ change with their content, so browsers may keep them
    setHeaders: (res, path) => path.startsWith(join(folder, 'assets')) && res.set('Cache-Control', 'public, max-age=31536000, immutable'),
  }));
  router.get(/^\/(?!(api|uploads|assets)(\/|$))/, (req, res) => {
    res.set('Cache-Control', 'no-cache').sendFile('index.html', { root: folder });
  });
  return router;
}
