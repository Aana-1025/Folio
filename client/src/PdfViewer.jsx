import { useEffect, useCallback, useRef, useState } from 'react';
import { Document, Page, pdfjs } from 'react-pdf';
import pdfWorker from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import 'react-pdf/dist/Page/TextLayer.css';
import { workspacePath } from './api';

pdfjs.GlobalWorkerOptions.workerSrc = pdfWorker;
const options = { isEvalSupported: false };

import {
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Maximize,
  Minimize,
  Search,
  ZoomIn,
  ZoomOut,
  X,
} from 'lucide-react';

// PDF.js splits a sentence across multiple spans. Keep a map back to DOM offsets.
function rangesFor(root, query) {
  const compact = (s) =>
    s
      .normalize('NFKC')
      .toLowerCase()
      .replace(/[\s\u00ad]/gu, '');
  const needle = compact(query);
  if (!needle) return [];
  let text = '';
  const positions = [];
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const node = walker.currentNode;
    for (let i = 0; i < node.length; i++) {
      const value = compact(node.data[i]);
      text += value;
      for (let j = 0; j < value.length; j++) positions.push([node, i]);
    }
  }
  const ranges = [];
  for (
    let i = text.indexOf(needle);
    i >= 0 && ranges.length < 100;
    i = text.indexOf(needle, i + needle.length)
  ) {
    const range = document.createRange();
    range.setStart(...positions[i]);
    const [node, offset] = positions[i + needle.length - 1];
    range.setEnd(node, offset + 1);
    ranges.push(range);
  }
  return ranges;
}

export default function PdfViewer({ source, target, navigate, full, toggle, select }) {
  const frame = useRef(null),
    scroller = useRef(null),
    ink = useRef(null);
  const [width, setWidth] = useState(0),
    [zoom, setZoom] = useState(1);
  const [tools, setTools] = useState(false),
    [query, setQuery] = useState('');
  const [feedback, setFeedback] = useState('');
  const page = target.page;
  useEffect(() => {
    if (!target.quote) return;
    const id = requestAnimationFrame(() => {
      setTools(false);
      setQuery('');
    });
    return () => cancelAnimationFrame(id);
  }, [target]);
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) =>
      setWidth(Math.max(0, Math.floor(entry.contentRect.width))),
    );
    observer.observe(scroller.current);
    return () => observer.disconnect();
  }, []);
  const paint = useCallback(() => {
    if (!ink.current) return;
    const layer = frame.current.querySelector('.textLayer');
    ink.current.replaceChildren();
    const search = tools && query ? query : target.quote;
    if (!layer || !search) {
      scroller.current.scrollTop = 0;
      setFeedback('');
      return;
    }
    const matches = rangesFor(layer, search);
    const box = frame.current.getBoundingClientRect();
    for (const range of matches) {
      for (const rect of range.getClientRects()) {
        if (!rect.width) continue;
        const mark = document.createElement('i');
        Object.assign(mark.style, {
          left: rect.left - box.left - 2 + 'px',
          top: rect.top - box.top + 'px',
          width: rect.width + 4 + 'px',
          height: rect.height + 'px',
        });
        ink.current.append(mark);
      }
    }
    const first = ink.current.firstChild;
    scroller.current.scrollTop = first
      ? Math.max(0, first.offsetTop - scroller.current.clientHeight * 0.48)
      : 0;
    setFeedback(
      !first
        ? tools && query
          ? 'No matches on this page'
          : 'Page opened · exact text unavailable'
        : tools && query
          ? matches.length + ' found'
          : '',
    );
  }, [target, tools, query]);
  useEffect(() => {
    const id = requestAnimationFrame(paint);
    return () => cancelAnimationFrame(id);
  }, [paint, width, zoom]);
  return (
    <section className="viewer" aria-label="PDF viewer">
      <div className="toolbar">
        <button
          onClick={() => setTools(!tools)}
          aria-label="PDF search and zoom"
          title="Search and zoom"
        >
          <BookOpen />
          <strong>Source document</strong>
        </button>
        <div className="pager">
          <button
            className="circle"
            disabled={page === 1}
            aria-label="Previous page"
            onClick={() => navigate(page - 1)}
          >
            <ChevronLeft />
          </button>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              e.currentTarget.elements.number.blur();
            }}
          >
            <input
              key={page}
              aria-label="Page number"
              name="number"
              inputMode="numeric"
              defaultValue={page}
              onBlur={(e) => {
                const n = Number(e.target.value);
                if (Number.isInteger(n) && n >= 1 && n <= source.pageCount) navigate(n);
                else e.target.value = page;
              }}
            />{' '}
            / {source.pageCount}
          </form>
          <button
            className="circle"
            disabled={page === source.pageCount}
            aria-label="Next page"
            onClick={() => navigate(page + 1)}
          >
            <ChevronRight />
          </button>
          <button
            title="Find on page and zoom"
            aria-label="Find on page and zoom"
            onClick={() => setTools(!tools)}
          >
            <Search />
          </button>
          <button title="Expand PDF" aria-label="Expand PDF" onClick={toggle}>
            {full ? <Minimize /> : <Maximize />}
          </button>
        </div>
      </div>
      {tools && (
        <div className="tools">
          <input
            aria-label="Find on page"
            autoFocus
            placeholder="Find on page"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <button aria-label="Zoom out" disabled={zoom <= 0.65} onClick={() => setZoom(zoom - 0.2)}>
            <ZoomOut />
          </button>
          <button onClick={() => setZoom(1)}>{Math.round(zoom * 100)}%</button>
          <button aria-label="Zoom in" disabled={zoom >= 2} onClick={() => setZoom(zoom + 0.2)}>
            <ZoomIn />
          </button>
          <button aria-label="Close search" onClick={() => setTools(false)}>
            <X />
          </button>
        </div>
      )}
      {feedback && <small role="status">{feedback}</small>}
      <div className="scrollpdf" ref={scroller}>
        <div
          className="paper"
          ref={frame}
          style={{ width: Math.floor(Math.min(width, 940) * zoom) }}
          onMouseUp={() => {
            const s = window.getSelection();
            if (s?.toString().trim() && frame.current.contains(s.anchorNode))
              select(s.toString().trim().slice(0, 540));
          }}
        >
          <Document
            file={source.file || '/api' + workspacePath(source.id) + '/pdf'}
            options={options}
            loading="Opening PDF…"
            error="Could not open this PDF."
          >
            {width > 0 && (
              <Page
                pageNumber={page}
                width={Math.floor(Math.min(width, 940) * zoom)}
                renderAnnotationLayer={false}
                onRenderTextLayerSuccess={paint}
              />
            )}
          </Document>
          <div aria-hidden="true" ref={ink} className="ink" />
        </div>
      </div>
    </section>
  );
}
