import { useEffect, useRef, useState } from 'react';
import { Document, Page, pdfjs } from 'react-pdf';
import pdfWorker from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import 'react-pdf/dist/Page/TextLayer.css';
import { workspacePath } from './api';

pdfjs.GlobalWorkerOptions.workerSrc = pdfWorker;
const options = { isEvalSupported: false };

export default function PdfViewer({ document, page, onPage }) {
  const frame = useRef(null);
  const scroller = useRef(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => {
      setWidth(Math.min(650, Math.floor(entry.contentRect.width)));
    });
    observer.observe(frame.current);
    return () => observer.disconnect();
  }, []);
  useEffect(() => { scroller.current.scrollTop = 0; }, [page]);

  const pdfUrl = `/api${workspacePath(document.id)}/pdf`;
  return (
    <div className="viewer">
      <div className="viewer-toolbar">
        <strong>Source document</strong>
        <div className="pager">
          <button type="button" aria-label="Previous page" disabled={page === 1} onClick={() => onPage(page - 1)}>←</button>
          <span aria-live="polite">Page {page} / {document.pageCount}</span>
          <button type="button" aria-label="Next page" disabled={page === document.pageCount} onClick={() => onPage(page + 1)}>→</button>
        </div>
      </div>
      <div className="viewer-scroll" ref={scroller}>
        <div className="page-frame" ref={frame}>
          <Document
            file={pdfUrl}
            options={options}
            loading={<p className="viewer-note" role="status">Opening PDF…</p>}
            error={<p className="viewer-note" role="alert">The PDF preview could not be loaded.</p>}
          >
            {width > 0 && <Page pageNumber={page} width={width} renderAnnotationLayer={false} />}
          </Document>
        </div>
      </div>
    </div>
  );
}
