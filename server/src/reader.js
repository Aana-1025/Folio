import { parentPort, workerData } from 'node:worker_threads';
import { extractPdf } from './pdf.js';
try {
  parentPort.postMessage(await extractPdf(Buffer.from(workerData.pdf), workerData.ocr));
} catch (e) {
  parentPort.postMessage({
    status: e.status || 422,
    error: e.status ? e.message : 'PDF processing failed.',
  });
}
