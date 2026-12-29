// GitHub Pages has no server process. Keep each workspace in this browser.
import { pdfjs } from 'react-pdf';
import worker from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { answerQuestion } from '../../server/src/assistant.js';
import { suggestions } from '../../server/src/search.js';
import { chunkPages, maxPages, maxBytes, maxCharacters } from '../../server/src/text.js';
pdfjs.GlobalWorkerOptions.workerSrc = worker;
const root = new URL(import.meta.env.BASE_URL, location.origin).href;

let dbPromise;
async function transaction(mode, operation) {
  dbPromise ??= new Promise((resolve, reject) => {
    const request = indexedDB.open('folio-pdf-workspaces', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('documents');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(new Error('Allow local browser storage to open a PDF.'));
  });
  const db = await dbPromise;
  return new Promise((resolve, reject) => {
    const tx = db.transaction('documents', mode);
    const request = operation(tx.objectStore('documents'));
    tx.oncomplete = () => resolve(request.result);
    tx.onabort = () => reject(new Error('Could not save the PDF. Check available browser storage.'));
  });
}

async function startOCR() {
  const path = root + 'ocr/';
  const { default: tesseract } = await import(/* @vite-ignore */ path + 'tesseract.js');
  return tesseract.createWorker('eng', 1, {
    workerPath: path + 'worker.min.js',
    corePath: path + 'core.wasm.js',
    langPath: path,
    workerBlobURL: false,
  });
}

async function readScan(page, ocr) {
  const { width, height } = page.getViewport({ scale: 1 });
  const viewport = page.getViewport({ scale: Math.min(1450 / width, 2200 / height) });
  const canvas = document.createElement('canvas');
  canvas.width = viewport.width;
  canvas.height = viewport.height;
  await page.render({ canvasContext: canvas.getContext('2d'), viewport }).promise;
  return (await ocr.recognize(canvas)).data.text;
}

async function index(file, scan, signal) {
  if (!file || file.size > maxBytes) throw new Error('Choose a PDF up to 10 MB.');
  const task = pdfjs.getDocument({ data: await file.arrayBuffer(), isEvalSupported: false });
  let ocr,
    scans = 0,
    length = 0;
  const cancel = () => {
    task.destroy().catch(() => {});
    ocr?.terminate();
  };
  signal?.addEventListener('abort', cancel, { once: true });
  try {
    signal?.throwIfAborted();
    const pdf = await task.promise;
    if (pdf.numPages > maxPages) throw new Error('Choose a PDF with 100 pages or fewer.');
    const pages = [];
    for (let n = 1; n <= pdf.numPages; n++) {
      signal?.throwIfAborted();
      const page = await pdf.getPage(n);
      const { items } = await page.getTextContent();
      let text = items
        .map((i) => (i.str || '') + (i.hasEOL ? '\n' : ''))
        .join('')
        .trim();
      if (!text && scan) {
        if (++scans > 10) throw new Error('Choose up to 10 scanned pages for OCR.');
        ocr ??= await startOCR();
        signal?.throwIfAborted();
        text = await readScan(page, ocr);
      }
      length += text.length;
      if (length > maxCharacters)
        throw new Error('Too much text. Try an excerpt under 400,000 characters.');
      pages.push({ page: n, text });
      page.cleanup();
    }
    const chunks = chunkPages(pages);
    if (!chunks.length) throw new Error('No selectable text found. Try enabling English OCR.');
    return { chunks, pageCount: pdf.numPages };
  } finally {
    signal?.removeEventListener('abort', cancel);
    await ocr?.terminate();
    await task.destroy();
  }
}

// Keep the Blob out of the serialised Recents list. React-PDF reads it directly.
function documentFor({ metadata, file }) {
  return Object.defineProperty({ ...metadata }, 'file', { value: file });
}

export async function localRequest(path, { method = 'GET', body, signal } = {}, progress) {
  if (method === 'POST' && (path === '/demo' || path.split('?')[0] === '/workspaces')) {
    const demo = path === '/demo';
    let file = body?.get('pdf');
    if (demo) {
      const response = await fetch(root + 'guide.pdf', { signal });
      if (!response.ok) throw new Error('The sample is unavailable. Please reload.');
      file = await response.blob();
    }
    const { chunks, pageCount } = await index(file, path.endsWith('?ocr=1'), signal);
    signal?.throwIfAborted();
    const id = crypto.randomUUID();
    const metadata = {
      id,
      name: demo ? 'Harbor Bikes Field Guide.pdf' : file.name,
      pageCount,
      suggestions: suggestions(chunks),
    };
    const row = { metadata, file, chunks, turns: [] };
    await transaction('readwrite', (s) => s.add(row, id));
    return documentFor(row);
  }
  const [, , id, action] = path.split('/');
  if (method === 'DELETE') return transaction('readwrite', (s) => s.delete(id));
  const row = await transaction('readonly', (s) => s.get(id));
  if (!row) throw Object.assign(new Error('This PDF is no longer saved here.'), { status: 404 });
  if (!action) return { document: documentFor(row), turns: row.turns };
  if (action !== 'chat') throw new Error('Unknown workspace action.');
  const { question } = JSON.parse(body);
  const result = await answerQuestion({
    question,
    document: row,
    history: row.turns.slice(-4),
    progress,
  });
  signal?.throwIfAborted();
  result.createdAt = new Date().toISOString();
  // Re-read inside a write transaction so another tab cannot lose a turn or resurrect a deleted file.
  await transaction('readwrite', (s) => {
    const latest = s.get(id);
    latest.onsuccess = () => {
      if (!latest.result) {
        s.transaction.abort();
        return;
      }
      const current = latest.result;
      current.turns = [...current.turns, result].slice(-100);
      s.put(current, id);
    };
    return latest;
  });
  return result;
}
