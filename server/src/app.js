import { randomUUID } from 'node:crypto';
import express from 'express';
import multer from 'multer';
import { answerQuestion, attachEmbeddings } from './assistant.js';
import { demoName, makePdf } from './demo.js';
import { HttpError } from './errors.js';
import { Worker } from 'node:worker_threads';
import { sentences } from './search.js';
import { maxBytes } from './pdf.js';

function parse(pdf, ocr, res) {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./reader.js', import.meta.url), {
      workerData: { pdf, ocr },
      execArgv: [],
    });
    const stop = () => {
      worker.terminate();
      reject(new HttpError(408, 'Reading stopped. Try a smaller PDF.'));
    };
    const timer = setTimeout(stop, ocr ? 120000 : 30000);
    res.once('close', stop);
    worker.once('message', (result) =>
      result.error ? reject(new HttpError(result.status, result.error)) : resolve(result),
    );
    worker.once('error', reject);
    worker.once('exit', () => {
      clearTimeout(timer);
      res.off('close', stop);
      reject(new Error('Reader closed'));
    });
  });
}

export function createApp({ store, embedder, generator, dist, users = {} }) {
  const app = express();
  const pending = new Set();
  let ingestions = 0;
  const upload = multer({ limits: { fileSize: maxBytes + 1, files: 1, fields: 0, parts: 2 } });
  app.use((req, res, next) => {
    if (req.headers['sec-fetch-site'] === 'cross-site' && req.method !== 'GET')
      return res.sendStatus(403);
    next();
  });
  if (Object.keys(users).length)
    app.use((req, res, next) => {
      const token = req.headers.authorization?.match(/^Basic (\S+)$/i)?.[1] || '';
      const auth = Buffer.from(token, 'base64').toString();
      const name = auth.split(':')[0];
      if (!name || !Object.hasOwn(users, name) || !users[name] || auth !== name + ':' + users[name]) {
        return res.set('WWW-Authenticate', 'Basic realm="Folio"').status(401).end();
      }
      req.owner = name;
      next();
    });
  app.use('/api/workspaces/:id', (req, res, next) => {
    const owner = store.owner(req.params.id);
    if (owner != null && owner !== (req.owner || ''))
      return res.status(404).json({ error: 'Workspace not found.' });
    next();
  });
  app.disable('x-powered-by');
  app.use(
    '/api',
    (_req, res, next) => {
      res.set({
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
        'Referrer-Policy': 'no-referrer',
      });
      next();
    },
    express.json({ limit: '8kb', inflate: false }),
  );

  const requireWorkspace = (id, get = store.metadata) => {
    const row = get(id);
    if (!row) throw new HttpError(404, 'Workspace not found. Open a PDF to start again.');
    return row;
  };

  async function ingest(pdf, originalName, req, res) {
    if (ingestions >= 2)
      throw new HttpError(429, 'The server is indexing other PDFs. Try again shortly.');
    ingestions++;
    try {
      const name =
        originalName
          .split(/[\\/]/u)
          .pop()
          .replace(/[\p{Cc}\p{Cf}]/gu, '')
          .trim()
          .slice(0, 180) || 'Document.pdf';
      const { pageCount, chunks } = await parse(pdf, req.query.ocr === '1', res);
      const index = await attachEmbeddings(chunks, embedder);
      const id = randomUUID();
      if (res.destroyed) throw new HttpError(408, 'Cancelled.');
      store.insert({ owner: req.owner, id, name, pageCount, pdf, ...index });
      return {
        id,
        name,
        pageCount,
        suggestions: suggestions(chunks),
        semantic: Boolean(index.embeddingProfile),
      };
    } finally {
      ingestions--;
    }
  }

  function suggestions(chunks) {
    const topics = chunks
      .flatMap((c) =>
        sentences(c)
          .filter((t) => t.length >= 15 && t.length < 200 && /[.!?]$/.test(t))
          .map((t) => t.match(/^(?:The |An? )?([\p{L}\d-]+(?: [\p{L}\d-]+){0,2})/iu)?.[1]),
      )
      .filter(Boolean);
    return [...new Set(topics)].slice(0, 3).map((t) => 'What does the document say about ' + t + '?');
  }
  app.get('/api/health', (_req, res) =>
    res.json({
      status: 'ok',
      reader: _req.owner || null,
      generation: generator ? 'configured' : 'extractive',
      semanticSearch: Boolean(embedder),
    }),
  );
  app.post('/api/workspaces', upload.single('pdf'), async (req, res) => {
    if (!req.file) throw new HttpError(400, 'Choose a PDF to upload.');
    res.status(201).json(await ingest(req.file.buffer, req.file.originalname, req, res));
  });
  app.post('/api/demo', async (req, res) => {
    res.status(201).json(await ingest(makePdf(), demoName, req, res));
  });
  app.get('/api/workspaces/:id', (req, res) => {
    const document = requireWorkspace(req.params.id);
    const doc = store.document(document.id);
    res.json({
      document: {
        ...document,
        suggestions: suggestions(doc.chunks),
        semantic: Boolean(doc.embeddingProfile),
      },
      turns: store.turns(document.id),
    });
  });
  app.get('/api/workspaces/:id/pdf', (req, res) => {
    const file = requireWorkspace(req.params.id, store.file);
    res.type('application/pdf').send(Buffer.from(file));
  });
  app.post('/api/workspaces/:id/chat', async (req, res) => {
    const question = typeof req.body?.question === 'string' ? req.body.question.trim() : '';
    if (!question || question.length > 600)
      throw new HttpError(400, 'Enter a question up to 600 characters.');
    const id = req.params.id;
    if (pending.has(id)) throw new HttpError(409, 'Wait for the current answer to finish.');
    const document = requireWorkspace(id, store.document);
    pending.add(id);
    const stream = req.headers.accept === 'application/x-ndjson';
    if (stream) res.type('application/x-ndjson');
    const emit = (event) => res.write(JSON.stringify(event) + '\n');
    try {
      const response = await answerQuestion({
        progress: (message) => {
          if (stream) emit({ message });
        },
        question,
        document,
        history: store.turns(id, 4),
        generator,
        embedder,
      });
      requireWorkspace(id);
      response.createdAt = new Date().toISOString();
      store.save(id, response);
      // Only expose generated claims once the entire provider reply has passed validation.
      if (stream) {
        const { claims, ...turn } = response;
        for (const claim of claims) emit({ claim });
        emit({ turn });
        res.end();
      } else res.json(response);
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
      return res
        .status(tooLarge ? 413 : 400)
        .json({ error: tooLarge ? 'Choose a PDF up to 10 MB.' : 'Upload one PDF at a time.' });
    }
    if ([400, 413, 415].includes(error.status))
      return res.status(error.status).json({ error: 'Invalid request body.' });
    console.error('PDF workspace request failed', error.code || error.name);
    return res.status(500).json({ error: 'The request could not be completed. Try again.' });
  });
  return app;
}
