import { PDFParse } from 'pdf-parse';
import { HttpError } from './errors.js';

import { chunkPages, maxBytes, maxPages, maxCharacters } from './text.js';
export { chunkPages, maxBytes, maxPages, normalize } from './text.js';

export async function extractPdf(buffer, ocr = false) {
  if (buffer.length > maxBytes) throw new HttpError(413, 'Choose a PDF up to 10 MB.');
  if (!buffer.subarray(0, 1024).includes(Buffer.from('%PDF-'))) {
    throw new HttpError(415, 'Choose a valid PDF file.');
  }

  // PDF.js transfers its input buffer. Keep the original bytes for the viewer.
  const parser = new PDFParse({ data: Uint8Array.from(buffer), isEvalSupported: false });
  let result;
  try {
    result = await parser.getText({ first: maxPages });
    if (ocr && result.total <= maxPages) {
      const scans = result.pages.filter((p) => !p.text.trim());
      if (scans.length > 10) throw new HttpError(422, 'Choose at most 10 scanned pages for OCR.');
      if (scans.length) {
        const { createWorker } = await import('tesseract.js');
        const { default: lang } = await import('@tesseract.js-data/eng');
        const worker = await createWorker('eng', 1, { langPath: lang.langPath, cacheMethod: 'none' });
        try {
          for (const page of scans) {
            const shot = await parser.getScreenshot({
              partial: [page.num],
              desiredWidth: 1450,
              imageBuffer: true,
              imageDataUrl: false,
            });
            page.text = (await worker.recognize(Buffer.from(shot.pages[0].data))).data.text;
          }
        } finally {
          await worker.terminate();
        }
      }
    }
  } catch (error) {
    if (error instanceof HttpError) throw error;
    throw new HttpError(422, 'This PDF could not be read. Try an unlocked, text-based PDF.');
  } finally {
    await parser.destroy().catch(() => {});
  }
  if (result.total > maxPages) throw new HttpError(422, 'Choose a PDF with 100 pages or fewer.');
  const pages = result.pages.map(({ num, text }) => ({
    page: num,
    text: text.replace(/\n-- \d+ of \d+ --\s*$/u, ''),
  }));
  if (pages.reduce((length, page) => length + page.text.length, 0) > maxCharacters) {
    throw new HttpError(422, 'This PDF contains too much text. Try a smaller excerpt.');
  }
  const chunks = chunkPages(pages);
  if (!chunks.length)
    throw new HttpError(422, 'No selectable text was found. Scanned PDFs need OCR first.');
  return { pageCount: result.total, chunks };
}
