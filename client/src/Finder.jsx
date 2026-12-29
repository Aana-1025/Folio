import { useState } from 'react';
import { Document, Page, pdfjs } from 'react-pdf';
import worker from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { workspacePath } from './api';
import { Search } from 'lucide-react';
pdfjs.GlobalWorkerOptions.workerSrc = worker;
export default function Finder({ source, chunks, go, page }) {
  const [query, setQuery] = useState(''),
    [offset, setOffset] = useState(() => Math.floor((page - 1) / 6) * 6);
  const q = query.toLowerCase().trim();
  const seen = new Set();
  const hits = [];
  if (q)
    for (const { page, text } of chunks) {
      const i = text.toLowerCase().indexOf(q);
      if (i < 0 || seen.has(page)) continue;
      seen.add(page);
      hits.push({ page, quote: text.slice(Math.max(0, i - 44), i + q.length + 60) });
    }
  return (
    <>
      <div className="row search">
        <Search />
        <input
          autoFocus
          placeholder="Search all pages"
          aria-label="Search all pages"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </div>
      {q ? (
        <>
          <p>{hits.length} matching pages</p>
          {hits.map(({ page, quote }) => (
            <button className="hit" key={page} onClick={() => go({ page, quote: q })}>
              <b>Page {page}</b> · {quote}
            </button>
          ))}
        </>
      ) : (
        <>
          <Document file={source.file || '/api' + workspacePath(source.id) + '/pdf'} className="thumbs">
            {Array.from(
              { length: Math.min(6, source.pageCount - offset) },
              (_, i) => offset + i + 1,
            ).map((n) => (
              <button
                key={n}
                className="thumb"
                aria-label={'Go to page ' + n}
                onClick={() => go({ page: n })}
              >
                <Page pageNumber={n} width={115} renderTextLayer={false} renderAnnotationLayer={false} />{' '}
                {n}
              </button>
            ))}
          </Document>
          <div className="studyrow">
            <button disabled={!offset} onClick={() => setOffset(offset - 6)}>
              Previous
            </button>
            <button disabled={offset + 6 >= source.pageCount} onClick={() => setOffset(offset + 6)}>
              Next
            </button>
          </div>
        </>
      )}
    </>
  );
}
