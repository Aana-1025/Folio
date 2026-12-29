import { PDFParse } from 'pdf-parse';
import { HttpError } from './errors.js';

export const maxBytes = 10 * 1024 * 1024;
export const maxPages = 100;
const maxCharacters = 400_000;

export function normalize(text) {
  return text.replace(/\s+/gu, ' ').trim();
}

export function chunkPages(pages, size = 920, overlap = 140) {
  const chunks = [];
  for (const { page, text } of pages) {
    const blocks = [];
    for (const line of text.split(/\n/).map(normalize).filter(Boolean)) {
      const last = blocks.at(-1);
      if (last && !/[.!?:]$/.test(last) && (/^\p{Ll}/u.test(line) || last.length >= 45))
        blocks[blocks.length - 1] += ' ' + line;
      else blocks.push(line);
    }
    const clean = blocks.join(' ');
    let start = 0;
    while (start < clean.length) {
      let end = Math.min(start + size, clean.length);
      if (end < clean.length) {
        const boundary = clean.lastIndexOf(' ', end);
        if (boundary > start + size * 0.7) end = boundary;
        if (/[\uD800-\uDBFF]/u.test(clean[end - 1])) end--;
      }
      let offset = 0;
      const pieces = blocks
        .map((block) => {
          const pos = offset;
          offset += block.length + 1;
          return block.slice(Math.max(0, start - pos), Math.max(0, end - pos)).trim();
        })
        .filter(Boolean);
      chunks.push({
        blocks: pieces,
        id: `p${page}-${chunks.length + 1}`,
        page,
        text: clean.slice(start, end).trim(),
      });
      if (end === clean.length) break;
      const overlapStart = end - overlap;
      const nextWord = clean.indexOf(' ', overlapStart);
      start = nextWord >= overlapStart && nextWord < end ? nextWord + 1 : overlapStart;
      if (/[\uDC00-\uDFFF]/u.test(clean[start])) start--;
    }
  }
  return chunks;
}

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
