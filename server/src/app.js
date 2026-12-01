import { randomUUID } from 'node:crypto';
import express from 'express';
import multer from 'multer';
import { answerQuestion, attachEmbeddings } from './assistant.js';
import { demoName, makePdf } from './demo.js';
import { HttpError } from './errors.js';
import { extractPdf, maxBytes } from './pdf.js';

export function createApp({ store, embedder, generator, dist }) {
  const app = express();
  const pending = new Set();
  let ingestions = 0;
  const upload = multer({ limits: { fileSize: maxBytes + 1, files: 1, fields: 0, parts: 2 } });
  app.disable('x-powered-by');
  app.use('/api', (_req, res, next) => {
    res.set({ 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer' });
    next();
  }, express.json({ limit: '8kb', inflate: false }));

  const requireWorkspace = (id, get = store.metadata) => {
    const row = get(id);
    if (!row) throw new HttpError(404, 'Workspace not found. Open a PDF to start again.');
    return row;
  };

  async function ingest(pdf, originalName) {
    if (ingestions >= 2) throw new HttpError(429, 'The server is indexing other PDFs. Try again shortly.');
    ingestions++;
    try {
      const name = originalName.split(/[\\/]/u).pop().replace(/[\p{Cc}\p{Cf}]/gu, '').trim().slice(0, 180) || 'Document.pdf';
      const { pageCount, chunks } = await extractPdf(pdf);
      const index = await attachEmbeddings(chunks, embedder);
      const id = randomUUID();
      store.insert({ id, name, pageCount, pdf, ...index });
      return { id, name, pageCount };
    } finally {
      ingestions--;
    }
  }

  app.get('/api/health', (_req, res) => res.json({
    status: 'ok',
    generation: generator ? 'configured' : 'extractive',
    semanticSearch: Boolean(embedder),
  }));
  app.post('/api/workspaces', upload.single('pdf'), async (req, res) => {
    if (!req.file) throw new HttpError(400, 'Choose a PDF to upload.');
    res.status(201).json(await ingest(req.file.buffer, req.file.originalname));
  });
  app.post('/api/demo', async (_req, res) => {
    res.status(201).json(await ingest(makePdf(), demoName));
  });
  app.get('/api/workspaces/:id', (req, res) => {
    const document = requireWorkspace(req.params.id);
    res.json({ document, turns: store.turns(document.id) });
  });
  app.get('/api/workspaces/:id/pdf', (req, res) => {
    const file = requireWorkspace(req.params.id, store.file);
    res.type('application/pdf').send(Buffer.from(file));
  });
  app.post('/api/workspaces/:id/chat', async (req, res) => {
    const question = typeof req.body?.question === 'string' ? req.body.question.trim() : '';
    if (!question || question.length > 600) throw new HttpError(400, 'Enter a question up to 600 characters.');
    const id = req.params.id;
    if (pending.has(id)) throw new HttpError(409, 'Wait for the current answer to finish.');
    const document = requireWorkspace(id, store.document);
    pending.add(id);
    try {
      const response = await answerQuestion({ question, document, history: store.turns(id, 4), generator, embedder });
      requireWorkspace(id);
      store.save(id, response);
      res.json(response);
    } finally {
      pending.delete(id);
    }
  });
  app.delete('/api/workspaces/:id', (req, res) => {
    if (pending.has(req.params.id)) throw new HttpError(409, 'Wait for the current answer to finish.');
    if (!store.remove(req.params.id)) requireWorkspace(req.params.id);
    res.status(204).end();
  });

  app.use('/api', (_req, res) => res.status(404).json({ error: 'API route not found.' }));
  if (dist) app.use(express.static(dist));
  app.use((error, _req, res, next) => {
    if (res.headersSent) return next(error);
    if (error instanceof HttpError) return res.status(error.status).json({ error: error.message });
    if (error instanceof multer.MulterError) {
      const tooLarge = error.code === 'LIMIT_FILE_SIZE';
      return res.status(tooLarge ? 413 : 400).json({ error: tooLarge ? 'Choose a PDF up to 10 MB.' : 'Upload one PDF at a time.' });
    }
    if ([400, 413, 415].includes(error.status)) return res.status(error.status).json({ error: 'Invalid request body.' });
    console.error('PDF workspace request failed', error.code || error.name);
    return res.status(500).json({ error: 'The request could not be completed. Try again.' });
  });
  return app;
}
