import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { request, workspacePath } from './api';

const PdfViewer = lazy(() => import('./PdfViewer'));
const starterQuestions = [
  'How long do standard bike loans last?',
  'Where can I return a bike after hours?',
  'When will I receive my deposit refund?',
];
const recentKey = 'folio-workspaces-v1';
const demoName = 'Harbor Bikes Field Guide.pdf';

function readRecent() {
  try {
    const value = JSON.parse(localStorage.getItem(recentKey) || '[]');
    return Array.isArray(value) ? value.filter((item) => item?.id && typeof item.name === 'string') : [];
  } catch {
    return [];
  }
}

function Landing({ recent, busy, error, onFile, onDemo, onOpen }) {
  const [dragging, setDragging] = useState(false);
  const fileInput = useRef(null);
  return (
    <main className="landing">
      <div className="landing-inner">
        <section className="intro">
          <p className="eyebrow"><span className="status-dot" /> PDF research workspace</p>
          <h1>Read with<br /><em>the source open.</em></h1>
          <p className="intro-copy">Ask a question about a PDF. Follow the answer straight to the passage it came from.</p>
          <button className="text-button" onClick={onDemo} disabled={busy}>Try the sample PDF <span aria-hidden="true">↗</span></button>
        </section>
        <section className="ingest-card" aria-labelledby="upload-title">
          <div className="upload-heading">
            <h2 id="upload-title">Open a document</h2>
            <p>PDF up to 10 MB and 100 pages</p>
          </div>
          <button
            className={`drop-area ${dragging ? 'is-dragging' : ''}`}
            disabled={busy}
            onDragOver={(event) => { event.preventDefault(); if (!busy) setDragging(true); }}
            onDragLeave={() => setDragging(false)}
            onDrop={(event) => {
              event.preventDefault();
              setDragging(false);
              if (!busy) onFile(event.dataTransfer.files[0]);
            }}
            onClick={() => fileInput.current.click()}
          >
            <span className="file-mark" aria-hidden="true"><span>PDF</span></span>
            <strong>{busy ? 'Opening document…' : 'Choose a PDF'}</strong>
            <span>{busy ? 'Preparing it for search' : 'or drop it here'}</span>
          </button>
          <input
            aria-label="PDF file"
            type="file"
            accept=".pdf,application/pdf"
            hidden
            ref={fileInput}
            onChange={(event) => { onFile(event.target.files[0]); event.target.value = ''; }}
          />
          {busy && <p className="upload-note" role="status">Preparing the PDF workspace…</p>}
          {error && <p className="error" role="alert">{error}</p>}
          {recent.length > 0 && <div className="recent">
            <h3>Recent documents</h3>
            {recent.map((item) => (
              <button key={item.id} onClick={() => onOpen(item.id)} disabled={busy}>
                <span>{item.name}</span><span aria-hidden="true">↗</span>
              </button>
            ))}
          </div>}
        </section>
      </div>
    </main>
  );
}

function Turn({ turn, pending, onPage }) {
  return (
    <article className="turn">
      <p className="question">{turn.question}</p>
      <div className="answer">
        <span className="answer-mark" aria-hidden="true">F</span>
        <div className="answer-content">
          <p className="answer-label">{pending ? 'Searching the PDF…' : turn.mode === 'model' ? 'Folio answer' : 'Folio · source evidence'}</p>
          {turn.message && <p className="refusal">{turn.message}</p>}
          {turn.claims?.map(({ text, citation }, index) => (
            <div className="claim" key={index}>
              <p>{text}</p>
              <button className="citation" onClick={() => onPage(citation.page)}>
                <span aria-hidden="true">↗</span> Page {citation.page}
              </button>
              {turn.mode === 'model' && <details className="source-quote">
                <summary>Read supporting passage</summary>
                <blockquote>{citation.quote}</blockquote>
              </details>}
            </div>
          ))}
          {turn.notice && <p className="answer-notice">{turn.notice}</p>}
        </div>
      </div>
    </article>
  );
}

function Workspace({ document, turns, busy, error, onAsk, onDelete }) {
  const [question, setQuestion] = useState('');
  const [page, setPage] = useState(1);
  const [panel, setPanel] = useState('chat');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const bottom = useRef(null);
  useEffect(() => { bottom.current?.scrollIntoView({ block: 'nearest' }); }, [turns, busy]);

  function openPage(number) {
    setPage(number);
    setPanel('pdf');
  }

  async function submit(event) {
    event.preventDefault();
    const submitted = question.trim();
    if (!submitted || busy) return;
    setQuestion('');
    if (!await onAsk(submitted)) setQuestion((current) => current || submitted);
  }

  return (
    <main className="workspace">
      <div className="document-bar">
        <div className="document-name">
          <span title={document.name}>{document.name}</span>
          <span className="page-count">{document.pageCount} {document.pageCount === 1 ? 'page' : 'pages'}</span>
        </div>
        {confirmDelete ? (
          <div className="delete-actions">
            <button className="danger" disabled={Boolean(busy)} onClick={onDelete}>Confirm delete</button>
            <button onClick={() => setConfirmDelete(false)}>Cancel</button>
          </div>
        ) : <button className="subtle-button" disabled={Boolean(busy)} onClick={() => setConfirmDelete(true)}>Delete PDF</button>}
      </div>
      <div className="mobile-tabs" aria-label="Workspace view">
        <button aria-pressed={panel === 'chat'} onClick={() => setPanel('chat')}>Questions</button>
        <button aria-pressed={panel === 'pdf'} onClick={() => setPanel('pdf')}>Source PDF</button>
      </div>
      <div className={`workspace-grid show-${panel}`}>
        <section className="chat-panel" aria-label="Document questions">
          <div className="messages" role="log" aria-label="Conversation">
            {!turns.length && !busy && <div className="empty-chat">
              <h1>Ask your PDF.</h1>
              <p>Open a cited page to check the evidence yourself.</p>
              {document.name === demoName && <div className="suggestions">
                {starterQuestions.map((item) => <button key={item} onClick={() => onAsk(item)}>{item}<span aria-hidden="true">↗</span></button>)}
              </div>}
            </div>}
            {turns.map((turn, index) => <Turn key={index} turn={turn} onPage={openPage} />)}
            {typeof busy === 'string' && <Turn turn={{ question: busy }} pending onPage={openPage} />}
            <div ref={bottom} />
          </div>
          <div className="composer-wrap">
            {error && <p className="error" role="alert">{error}</p>}
            <form className="composer" onSubmit={submit}>
              <input aria-label="Ask about this PDF" placeholder="Ask about this PDF…" maxLength={600} value={question} onChange={(event) => setQuestion(event.target.value)} />
              <button type="submit" disabled={Boolean(busy) || !question.trim()}>Ask <span aria-hidden="true">↑</span></button>
            </form>
          </div>
        </section>
        <section className="source-panel" aria-label="PDF viewer">
          <Suspense fallback={<p className="viewer-note" role="status">Loading PDF viewer…</p>}>
            <PdfViewer document={document} page={page} onPage={setPage} />
          </Suspense>
        </section>
      </div>
    </main>
  );
}

export default function App() {
  const [document, setDocument] = useState(null);
  const [recent, setRecent] = useState(readRecent);
  const [turns, setTurns] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const operation = useRef(false);

  function saveRecent(items) {
    setRecent(items);
    try { localStorage.setItem(recentKey, JSON.stringify(items)); }
    catch { /* The current workspace is usable if browser storage is disabled. */ }
  }

  async function run(task, status = true, onError) {
    if (operation.current) return false;
    operation.current = true;
    setBusy(status);
    setError('');
    try { await task(); return true; }
    catch (failure) { setError(failure.message); onError?.(failure); return false; }
    finally { operation.current = false; setBusy(false); }
  }

  function activate(next, history = []) {
    saveRecent([next, ...recent.filter((item) => item.id !== next.id)]);
    setDocument(next);
    setTurns(history);
  }

  function openFile(file) {
    if (!file) return;
    if (!/\.pdf$/iu.test(file.name) && file.type !== 'application/pdf') return setError('Choose a PDF file.');
    if (file.size > 10 * 1024 * 1024) return setError('Choose a PDF up to 10 MB.');
    const body = new FormData();
    body.append('pdf', file);
    run(async () => activate(await request('/workspaces', { method: 'POST', body })));
  }

  function openRecent(id) {
    run(async () => {
      const data = await request(workspacePath(id));
      activate(data.document, data.turns);
    }, true, (failure) => {
      if (failure.status === 404) saveRecent(recent.filter((item) => item.id !== id));
    });
  }

  function ask(question) {
    return run(async () => {
      const turn = await request(`${workspacePath(document.id)}/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question }),
      });
      setTurns((history) => [...history, turn]);
    }, question);
  }

  function remove() {
    run(async () => {
      await request(workspacePath(document.id), { method: 'DELETE' });
      saveRecent(recent.filter((item) => item.id !== document.id));
      setDocument(null);
      setTurns([]);
    });
  }

  return (
    <div className="app">
      <header className="site-header">
        <button className="wordmark" disabled={Boolean(busy)} onClick={() => { setDocument(null); setError(''); }}>
          <span className="brand-mark" aria-hidden="true">F</span><span>Folio</span>
        </button>
        {document && <button className="header-action" disabled={Boolean(busy)} onClick={() => { setDocument(null); setError(''); }}>＋ New PDF</button>}
      </header>
      {document ? <Workspace key={document.id} document={document} turns={turns} busy={busy} error={error} onAsk={ask} onDelete={remove} /> : <>
        <Landing recent={recent} busy={Boolean(busy)} error={error} onFile={openFile} onOpen={openRecent}
          onDemo={() => run(async () => activate(await request('/demo', { method: 'POST' })))} />
        <footer>Antara Utane <span aria-hidden="true">·</span> Scaler School of Technology</footer>
      </>}
    </div>
  );
}
