import { mkdir, copyFile, writeFile } from 'node:fs/promises';
import { makePdf } from '../server/src/demo.js';
const out = 'dist-pages';
await mkdir(out + '/ocr', { recursive: true });
await writeFile(out + '/guide.pdf', makePdf());
for (const [src, dest] of [
  ['tesseract.js/dist/tesseract.esm.min.js', 'tesseract.js'],
  ['tesseract.js/dist/worker.min.js', 'worker.min.js'],
  ['tesseract.js/dist/worker.min.js.LICENSE.txt', 'worker.min.js.LICENSE.txt'],
  ['tesseract.js-core/tesseract-core-lstm.wasm.js', 'core.wasm.js'],
  ['tesseract.js-core/LICENSE', 'LICENSE.txt'],
  ['@tesseract.js-data/eng/4.0.0/eng.traineddata.gz', 'eng.traineddata.gz'],
])
  await copyFile('../server/node_modules/' + src, out + '/ocr/' + dest);
