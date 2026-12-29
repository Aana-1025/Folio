import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { request, workspacePath } from './api';
import {
  ArrowUpRight,
  BookOpen,
  CheckCheck,
  ChevronRight,
  FileText,
  GripVertical,
  Library,
  LoaderCircle,
  Moon,
  Paperclip,
  Plus,
  Send,
  Smile,
  Sun,
  Trash2,
  Upload,
  X,
  Heart,
  Search,
  Download,
  Columns2,
  Copy,
  NotebookPen,
} from 'lucide-react';
import '@fontsource-variable/nunito';
import { GraduationCap, PanelLeft, ThumbsUp, ThumbsDown, Sparkles, Files } from 'lucide-react';
import Study from './Study';
import NotebookSync from './NotebookSync';
import CloudSync from './Cloud';
import Coach from './Coach.jsx';
import { remote, forgetFolder } from './sync';
const Finder = lazy(() => import('./Finder'));
const Viewer = lazy(() => import('./PdfViewer'));
function read(k, initial) {
  try {
    return JSON.parse(localStorage.getItem(k)) ?? initial;
  } catch {
    return initial;
  }
}
function save(k, v) {
  try {
    localStorage.setItem(k, JSON.stringify(v));
  } catch {
    return false;
  }
  return true;
}
const cat = <img src={import.meta.env.BASE_URL + 'folio.svg'} alt="" />;
const demo = 'Harbor Bikes Field Guide.pdf';
const questions = [
  'How much is the deposit?',
  'When will I receive my deposit refund?',
  'What time do I have to return my bike?',
];
const format = (t) =>
  t ? new Date(t).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }) : '';
const date = (t) => new Date(t).toLocaleDateString();
const flatten = (t, name) =>
  [
    t.question,
    ...(t.claims || []).map((c) => c.text + ' (' + name + ', p. ' + c.citation.page + ')'),
    t.message,
  ]
    .filter(Boolean)
    .join('\n');
function download(name, text) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: 'text/markdown' }));
  a.download = name + '.md';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
function Turn({ turn, open, source, pending, bookmark, marked, explain }) {
  const [vote, setVote] = useState(() => read('vote' + source?.id + turn.createdAt, 0));
  function feedback(value) {
    const next = vote === value ? 0 : value;
    setVote(next);
    save('vote' + source.id + turn.createdAt, next);
  }
  const [copied, setCopied] = useState(false);
  return (
    <article>
      <div className="mine">
        <p>{turn.question}</p>
        <small>
          {format(turn.createdAt)}
          {!pending && <CheckCheck size={18} />}
        </small>
      </div>
      <div className="reply">
        <div className="avatar">{cat}</div>
        <div className="bubble">
          {pending && <span role="status">{pending}</span>}
          {turn.message && <p>{turn.message}</p>}
          {turn.claims?.map(({ text, citation }, i) => (
            <div key={i} className="claim">
              <p>
                {text
                  .split(/(\bwithin [\w-]+ (?:business )?days\b)/gi)
                  .map((part, j) => (j % 2 ? <b key={j}>{part}</b> : part))}
              </p>
              <button className="cite" title={citation.quote} onClick={() => open(citation)}>
                <FileText />
                Page {citation.page}
                <ArrowUpRight />
              </button>
              <button className="why" onClick={() => explain({ ...citation, question: turn.question })}>
                <Sparkles />
                Explain
              </button>
              {turn.mode === 'model' && (
                <details>
                  <summary>Source passage</summary>
                  {citation.quote}
                </details>
              )}
            </div>
          ))}
          {turn.related && (
            <details>
              <summary>Related passage · unverified</summary>
              {turn.related.text}
              <button onClick={() => open(turn.related.citation)}>
                Page {turn.related.citation.page}
              </button>
            </details>
          )}
          {turn.notice && <small>{turn.notice}</small>}
          {!pending && (
            <>
              <div className="actions">
                <button aria-label="Helpful" aria-pressed={vote === 1} onClick={() => feedback(1)}>
                  <ThumbsUp />
                </button>
                <button aria-label="Not helpful" aria-pressed={vote === -1} onClick={() => feedback(-1)}>
                  <ThumbsDown />
                </button>
                <button
                  aria-label="Save answer"
                  title="Save answer"
                  aria-pressed={marked}
                  onClick={bookmark}
                >
                  <Heart fill={marked ? 'currentColor' : 'none'} />
                </button>
                <button
                  aria-label="Copy with citations"
                  title="Copy with citations"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(flatten(turn, source.name));
                      setCopied(true);
                      setTimeout(() => setCopied(false), 1500);
                    } catch {
                      window.prompt('Copy your answer', flatten(turn, source.name));
                    }
                  }}
                >
                  {copied ? 'Copied' : <Copy />}
                </button>
              </div>
              <small className="stamp">{format(turn.createdAt)}</small>
            </>
          )}
        </div>
      </div>
    </article>
  );
}
export default function App({ initial }) {
  const key = 'folio-workspaces-v1' + (initial?.reader ? ':' + initial.reader : '');
  const [today] = useState(() => date(Date.now()));
  const [study, setStudy] = useState(false),
    [tab, setTab] = useState('Overview'),
    [chunks, setChunks] = useState([]),
    [ratings, setRatings] = useState({}),
    [semantic, setSemantic] = useState(
      () => import.meta.env.MODE === 'pages' && read('folio-minilm', false),
    ),
    [selected, setSelected] = useState(''),
    [progress, setProgress] = useState(''),
    [toast, setToast] = useState('');
  const timer = useRef();
  function notify(message) {
    setToast(message);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setToast(''), 2100);
  }
  async function toggleAI() {
    if (semantic) {
      setSemantic(false);
      save('folio-minilm', false);
      return;
    }
    if (import.meta.env.MODE === 'pages')
      run('Loading MiniLM…', async (signal) => {
        const { rank } = await import('./pages.js');
        await rank();
        signal.throwIfAborted();
        setSemantic(true);
        save('folio-minilm', true);
        notify('Semantic search is ready');
      });
  }
  function prepare(destination) {
    if (study && destination === 'study') {
      setStudy(false);
      setDrawer('');
      setPanel('chat');
      return;
    }
    function launch(data) {
      setChunks(data);
      if (destination === 'study') {
        setStudy(true);
        setFull(false);
        setPanel('chat');
        setDrawer('');
      } else menu(destination);
    }
    if (chunks.length) launch(chunks);
    else
      run('Preparing pages…', async (signal) =>
        launch(await request(workspacePath(source.id) + '/study', { signal })),
      );
  }
  function explain(c) {
    setSelected(c);
    setSelection('');
    prepare('explain');
  }
  function restore(n, r) {
    notes(n);
    setRatings(r);
    save('study' + source.id, r);
  }
  function rate(key, value) {
    const next = { ...ratings, [key.id]: value };
    setRatings(next);
    if (!save('study' + source.id, next)) setError('Study progress could not be saved.');
  }
  function addNote(c) {
    const line = '> ' + c.quote + ' (p. ' + c.page + ')';
    if (!note.includes(line)) notes([note, line].filter(Boolean).join('\n\n'));
    notify('Saved to notebook');
  }
  const [recent, setRecent] = useState(() => read(key, [])),
    [source, setSource] = useState(),
    [turns, setTurns] = useState([]);
  const [target, setTarget] = useState({ page: 1 }),
    [panel, setPanel] = useState('chat'),
    [full, setFull] = useState(false);
  const [question, setQuestion] = useState(''),
    [busy, setBusy] = useState(''),
    [error, setError] = useState(''),
    [ocr, setOcr] = useState(false);
  const [drawer, setDrawer] = useState(''),
    [filter, setFilter] = useState(''),
    [dark, setDark] = useState(() => read('night', false)),
    [health, setHealth] = useState(initial);
  const [compare, setCompare] = useState([]),
    [results, setResults] = useState([]),
    [note, setNote] = useState(''),
    [saved, setSaved] = useState([]);
  const [selection, setSelection] = useState(''),
    [drag, setDrag] = useState(false),
    [emoji, setEmoji] = useState(false);
  const file = useRef(),
    input = useRef(),
    end = useRef(),
    operation = useRef(),
    split = useRef(),
    dialog = useRef();
  useEffect(() => {
    const ping = () =>
      request('/health')
        .then(setHealth)
        .catch(() => setHealth(false));
    ping();
    const timer = setInterval(ping, 30000);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    end.current?.scrollIntoView({ block: 'nearest' });
  }, [turns, busy, panel, study]);
  useEffect(() => {
    if (drawer) dialog.current.showModal();
    else dialog.current.close();
  }, [drawer]);
  useEffect(() => {
    function keys(e) {
      if ((e.ctrlKey || e.metaKey) && e.key === 'k') {
        e.preventDefault();
        setFilter('');
        setDrawer('library');
      }
      if (e.key === 'Escape') {
        setFull(false);
        setEmoji(false);
        setSelection('');
      }
    }
    window.addEventListener('keydown', keys);
    return () => window.removeEventListener('keydown', keys);
  }, []);
  function list(items) {
    setRecent(items);
    if (!save(key, items))
      setError('Browser storage is unavailable. This PDF may not appear in Recents.');
  }
  function show(doc, history = [], citation) {
    setDrawer('');
    setQuestion('');
    setFull(false);
    setSelection('');
    setEmoji(false);
    setFilter('');
    setResults([]);
    setCompare([]);
    setStudy(false);
    setTab('Overview');
    setChunks([]);
    setRatings(doc ? read('study' + doc.id, {}) : {});
    setSource(doc);
    setTurns(history);
    setPanel(citation ? 'pdf' : 'chat');
    setTarget(citation || { page: 1 });
    if (doc) {
      list([doc, ...recent.filter((i) => i.id !== doc.id)]);
      setNote(read('note' + doc.id, ''));
      setSaved(read('stars' + doc.id, []));
    }
  }
  async function run(label, task) {
    if (operation.current) return;
    const controller = new AbortController();
    operation.current = controller;
    setProgress('');
    setBusy(label);
    setError('');
    try {
      await task(controller.signal);
    } catch (e) {
      if (!controller.signal.aborted) setError(e.message);
    } finally {
      operation.current = null;
      setBusy('');
    }
  }
  function upload(pdf) {
    if (!pdf) return;
    if (!/\.pdf$/i.test(pdf.name) || pdf.size > 10485760) {
      setError('Choose a PDF up to 10 MB.');
      return;
    }
    const body = new FormData();
    body.append('pdf', pdf);
    run(ocr ? 'Reading scanned pages…' : 'Indexing pages…', async (signal) =>
      show(
        await request(
          '/workspaces' + (ocr ? '?ocr=1' : ''),
          { method: 'POST', body, signal },
          setProgress,
        ),
      ),
    );
  }
  function reopen(doc, citation) {
    run('Opening…', async (signal) => {
      try {
        const data = await request(workspacePath(doc.id), { signal });
        show(data.document, data.turns, citation || null);
      } catch (e) {
        if (e.status === 404) list(recent.filter((d) => d.id !== doc.id));
        throw e;
      }
    });
  }
  // OAuth returns to the original tab. Resume just the selected document.
  useEffect(() => {
    let id;
    try {
      id = sessionStorage.getItem('folio-connect');
    } catch {
      return;
    }
    if (!id) return;
    sessionStorage.removeItem('folio-connect');
    remote()
      .then(() => request(workspacePath(id)))
      .then((data) => {
        show(data.document, data.turns);
        setDrawer('notes');
      })
      .catch(() => setError('Could not reconnect. Open your PDF to retry.'));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  function remove() {
    run('Deleting…', async () => {
      await request(workspacePath(source.id), { method: 'DELETE' });
      list(recent.filter((d) => d.id !== source.id));
      save('note' + source.id, null);
      save('stars' + source.id, null);
      save('study' + source.id, null);
      localStorage.removeItem('sync:' + source.id);
      forgetFolder(source.id).catch(() => {});
      for (const t of turns) localStorage.removeItem('vote' + source.id + t.createdAt);
      show();
    });
  }
  function open(c) {
    setTarget({ ...c, active: true });
    setPanel('pdf');
    setSelection('');
  }
  function ask(q) {
    q = q.trim();
    setStudy(false);
    if (!q || busy) return;
    setDrawer('');
    setEmoji(false);
    setFilter('');
    setPanel('chat');
    setFull(false);
    setQuestion('');
    run('ask', async (signal) => {
      try {
        const send = (doc) =>
          request(
            workspacePath(doc.id) + '/chat',
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', Accept: 'application/x-ndjson' },
              body: JSON.stringify({ question: q, semantic }),
              signal,
            },
            (msg) => setStage(doc.id === source.id ? msg : 'Checking ' + doc.name + '…'),
          );
        const result = await send(source);
        if (result.claims?.length) {
          const citation = result.claims[0].citation;
          setTarget({ ...citation, active: false });
          if (!compare.length && /^explain\b/i.test(q)) {
            const passages = chunks.length
              ? chunks
              : await request(workspacePath(source.id) + '/study', { signal }).catch(() => null);
            if (passages) {
              setSelected({ ...citation, question: q });
              setChunks(passages);
              setDrawer('explain');
            }
          }
        }
        if (compare.length) {
          const rows = [{ doc: source, answer: result }];
          for (const doc of compare) {
            try {
              rows.push({ doc, answer: await send(doc) });
            } catch (e) {
              rows.push({ doc, answer: { message: e.message } });
            }
          }
          setResults(rows);
          setDrawer('results');
        }
        setTurns((h) => [...h, result]);
      } catch (e) {
        setQuestion(q);
        throw e;
      }
    });
    setStage('Looking through the pages…');
    setPending(q);
  }
  const [pending, setPending] = useState('');
  const [stage, setStage] = useState('');
  function menu(name) {
    setFilter('');
    setDrawer(name);
  }
  const starters =
    source?.name === demo ? questions : [...(source?.suggestions || []), 'Summarize this PDF'];
  function notes(value) {
    setNote(value);
    if (!save('note' + source.id, value)) setError('Could not save this note.');
  }
  function star(t) {
    const id = t.createdAt || t.question;
    const next = saved.includes(id) ? saved.filter((k) => k !== id) : [...saved, id];
    setSaved(next);
    save('stars' + source.id, next);
  }
  const mode =
    health === false
      ? 'Offline'
      : !health
        ? 'Connecting…'
        : health.generation === 'configured'
          ? 'Model enabled'
          : source?.semantic && health.semanticSearch
            ? 'Hybrid search'
            : semantic
              ? 'MiniLM · on-device'
              : import.meta.env.MODE === 'pages'
                ? 'On-device'
                : 'Local mode';
  const err = error && (
    <div className="error" role="alert">
      {error}
      <button onClick={() => setError('')} aria-label="Dismiss">
        <X />
      </button>
    </div>
  );
  const wait = busy && busy !== 'ask' && (
    <div className="wait" role="status">
      <LoaderCircle />
      {progress || busy}
      {busy !== 'Deleting…' && <button onClick={() => operation.current?.abort()}>Cancel</button>}
    </div>
  );
  const theme = (
    <button
      title="Switch theme"
      aria-label="Switch theme"
      onClick={() => {
        save('night', !dark);
        setDark(!dark);
      }}
    >
      {dark ? <Sun /> : <Moon />}
    </button>
  );
  return (
    <div className={'app' + (dark ? ' night' : '')}>
      <input
        ref={file}
        hidden
        type="file"
        accept=".pdf"
        onChange={(e) => {
          upload(e.target.files[0]);
          e.target.value = '';
        }}
      />
      {toast && (
        <div role="status" className="toast">
          {toast}
        </div>
      )}
      <header>
        <button
          aria-label="Folio home"
          className="brand"
          disabled={!!busy}
          onClick={() => {
            setError('');
            show();
          }}
        >
          {cat}Folio
        </button>
        {source ? (
          <>
            <button className="name" title="Library and notes" onClick={() => menu('library')}>
              <FileText />
              <b>{source.name}</b>
              <span>
                {source.pageCount} {source.pageCount === 1 ? 'page' : 'pages'}
              </span>
            </button>
            <button
              className="browse"
              disabled={!!busy}
              onClick={() => prepare('finder')}
              title="Thumbnails and search"
            >
              <Files />
              Pages
            </button>
            <button className="pink" disabled={!!busy} onClick={() => show()}>
              <Plus />
              New PDF
            </button>
            <button
              className="trash"
              disabled={!!busy}
              aria-label="Delete PDF"
              onClick={() => menu('delete')}
            >
              <Trash2 />
            </button>
          </>
        ) : (
          <nav>
            {theme}
            <button onClick={() => menu('library')}>
              <Library />
              Library
            </button>
          </nav>
        )}
      </header>
      {!source ? (
        <main className="home">
          <div className="intro">
            <div className="tag">
              <BookOpen />
              PDF research workspace
            </div>
            <h1>
              Read with
              <br />
              <em>the source open.</em>
            </h1>
            <p>Ask a question. Follow the answer straight to the passage it came from.</p>
            <button
              className="pink"
              disabled={!!busy}
              onClick={() =>
                run('Opening the field guide…', async (signal) =>
                  show(await request('/demo', { method: 'POST', signal })),
                )
              }
            >
              Try the sample PDF <ArrowUpRight />
            </button>
          </div>
          <section className="upload">
            <div className="peek">{cat}</div>
            <h2>Open a document</h2>
            <p>PDF up to 10 MB and 100 pages</p>
            {import.meta.env.MODE === 'pages' && (
              <p>Your PDFs and chats stay in this browser. Sync notes only if you choose.</p>
            )}
            <button
              className={'drop ' + (drag ? 'drag' : '')}
              disabled={!!busy}
              onDragOver={(e) => {
                e.preventDefault();
                setDrag(true);
              }}
              onDragLeave={() => setDrag(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDrag(false);
                upload(e.dataTransfer.files[0]);
              }}
              onClick={() => file.current.click()}
            >
              <Upload />
              <b>Choose a PDF</b>or drop it here
            </button>
            <label>
              <input type="checkbox" checked={ocr} onChange={(e) => setOcr(e.target.checked)} /> Read
              scanned pages with English OCR
            </label>
            {health && (health.semanticSearch || health.generation === 'configured') && (
              <p>Configured providers may receive document text and questions.</p>
            )}
            {recent.length > 0 && (
              <button className="last" onClick={() => reopen(recent[0])}>
                <FileText />
                <span>Resume {recent[0].name}</span>
                <ChevronRight />
              </button>
            )}
            {!drawer && (
              <>
                {err}
                {wait}
              </>
            )}
          </section>
          <footer>
            by Antara Utane <Heart size={15} />{' '}
            {health?.generation === 'extractive' && !health.semanticSearch ? 'Local mode' : 'Folio'}
          </footer>
        </main>
      ) : (
        <main ref={split} className={'desk ' + panel + (full ? ' full' : '')}>
          <div className="tabs">
            <button aria-pressed={panel === 'chat'} onClick={() => setPanel('chat')}>
              {study ? 'Study mode' : 'Questions'}
            </button>
            <button aria-pressed={panel === 'pdf'} onClick={() => setPanel('pdf')}>
              Source PDF
            </button>
          </div>
          <section className="left">
            <div className="profile">
              <div className="avatar">{cat}</div>
              <div>
                <strong>Folio</strong>
                <span title="Connection and answer mode">
                  <i className={health ? 'live' : ''} />
                  {mode}
                </span>
              </div>
              <button
                className="studybtn"
                aria-pressed={study}
                disabled={!!busy}
                onClick={() => prepare('study')}
              >
                <GraduationCap />
                {study ? 'Chat' : 'Study'}
              </button>
              <button
                className="notebtn"
                title="Open notebook"
                aria-label="Open notebook"
                onClick={() => menu('notes')}
              >
                <NotebookPen />
              </button>
              <button
                className="sidebutton"
                aria-label="Workspace menu"
                title="Library, notes and settings (Ctrl K)"
                disabled={!!busy}
                onClick={() => menu('library')}
              >
                <PanelLeft />
              </button>
            </div>
            {study ? (
              <Study
                explain={explain}
                chunks={chunks}
                source={source}
                open={open}
                save={addNote}
                status={ratings}
                rate={rate}
                tab={tab}
                setTab={setTab}
              />
            ) : (
              <>
                <div className="messages" role="log" aria-label="Conversation">
                  {!turns.length && busy !== 'ask' && (
                    <div className="introchat">
                      <div className="avatar">{cat}</div>
                      <h2>Ask your PDF</h2>
                      <p>Choose a question or write your own.</p>
                      {starters.map((q) => (
                        <button key={q} onClick={() => ask(q)}>
                          {q}
                          <ArrowUpRight />
                        </button>
                      ))}
                    </div>
                  )}
                  {turns.map((t, i) => (
                    <div key={source.id + (t.createdAt || i)}>
                      {t.createdAt &&
                        (!i ||
                          !turns[i - 1].createdAt ||
                          date(turns[i - 1].createdAt) !== date(t.createdAt)) && (
                          <span className="today">
                            {date(t.createdAt) === today ? 'Today' : date(t.createdAt)}
                          </span>
                        )}
                      <Turn
                        turn={t}
                        explain={explain}
                        source={source}
                        open={open}
                        bookmark={() => star(t)}
                        marked={saved.includes(t.createdAt || t.question)}
                      />
                    </div>
                  ))}
                  {busy === 'ask' && <Turn turn={{ question: pending }} pending={stage} />}
                  <div ref={end} />
                </div>
                {compare.length > 0 && (
                  <button className="compare" onClick={() => menu('library')}>
                    <Columns2 /> Comparing {compare.length + 1} PDFs · Manage
                  </button>
                )}
                <form
                  className="composer"
                  onSubmit={(e) => {
                    e.preventDefault();
                    ask(question);
                  }}
                >
                  <div className="peek">
                    {cat}
                    <i />
                    <i />
                    <Heart size={13} />
                    <Heart size={10} />
                  </div>
                  <button
                    type="button"
                    title="Open another PDF"
                    aria-label="Attach PDF"
                    disabled={!!busy}
                    onClick={() => file.current.click()}
                  >
                    <Paperclip />
                  </button>
                  <textarea
                    rows={1}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                        e.preventDefault();
                        ask(question);
                      }
                    }}
                    maxLength="600"
                    ref={input}
                    placeholder="Ask about this PDF..."
                    aria-label="Ask about this PDF"
                    value={question}
                    onChange={(e) => setQuestion(e.target.value)}
                    disabled={busy === 'ask'}
                  />
                  <button aria-label="Emoji" type="button" onClick={() => setEmoji(!emoji)}>
                    <Smile />
                  </button>
                  {emoji && (
                    <div className="emoji">
                      {['♡', '🌸', '🐱', '📖', '✨', '😊'].map((e) => (
                        <button
                          key={e}
                          type="button"
                          onClick={() => {
                            setQuestion((question + e).slice(0, 600));
                            setEmoji(false);
                            input.current.focus();
                          }}
                        >
                          {e}
                        </button>
                      ))}
                    </div>
                  )}
                  <button
                    className="pink"
                    disabled={!!busy || !question.trim()}
                    aria-label="Send question"
                  >
                    <Send />
                  </button>
                </form>
              </>
            )}
            {!drawer && (
              <>
                {err}
                {wait}
              </>
            )}
          </section>
          <div
            className="split"
            onPointerDown={(e) => e.currentTarget.setPointerCapture(e.pointerId)}
            onPointerMove={(e) => {
              if (e.currentTarget.hasPointerCapture(e.pointerId))
                split.current.style.setProperty(
                  '--left',
                  Math.max(35, Math.min(65, (e.clientX / window.innerWidth) * 100)) + '%',
                );
            }}
          >
            <GripVertical />
          </div>
          <Suspense fallback={<p>Opening PDF…</p>}>
            <Viewer
              key={source.id}
              source={source}
              target={target}
              navigate={(page) => open({ page })}
              full={full}
              toggle={() => setFull(!full)}
              select={setSelection}
            />
          </Suspense>
          {selection && (
            <div className="select">
              <button
                onClick={() => {
                  setFull(false);
                  setPanel('chat');
                  setStudy(false);
                  setQuestion(selection);
                  setSelection('');
                  requestAnimationFrame(() => input.current?.focus());
                }}
              >
                Ask about selection
              </button>
              <button
                onClick={() => {
                  notes(note + '\n> ' + selection + ' (p. ' + target.page + ')\n');
                  setSelection('');
                  menu('notes');
                }}
              >
                Save to notes
              </button>
              <button
                onClick={() => {
                  explain({ quote: selection, page: target.page });
                }}
              >
                Explain simply
              </button>
              <button aria-label="Clear selection" onClick={() => setSelection('')}>
                <X />
              </button>
            </div>
          )}
        </main>
      )}
      <dialog
        className={drawer}
        ref={dialog}
        onCancel={() => setDrawer('')}
        onClick={(e) => {
          if (e.target === e.currentTarget) setDrawer('');
        }}
      >
        <div className="drawer">
          <div className="row">
            <h2>
              {
                {
                  library: 'Library',
                  finder: 'Browse pages',
                  explain: 'Study this passage',
                  delete: 'Delete PDF?',
                  notes: 'Notebook',
                  results: 'Compare sources',
                }[drawer]
              }
            </h2>
            {theme}
            <button aria-label="Close" onClick={() => setDrawer('')}>
              <X />
            </button>
          </div>
          {drawer === 'finder' && (
            <Suspense fallback="Loading pages…">
              <Finder
                source={source}
                chunks={chunks}
                page={target.page}
                go={(c) => {
                  setDrawer('');
                  open(c);
                }}
              />
            </Suspense>
          )}
          {drawer === 'explain' && (
            <Coach
              enable={toggleAI}
              quote={selected.quote}
              question={selected.question}
              page={selected.page}
              chunks={chunks}
              semantic={semantic}
              open={(c) => {
                setDrawer('');
                open(c);
              }}
              save={(c) => {
                addNote(c);
                menu('notes');
              }}
            />
          )}
          {drawer === 'delete' && (
            <>
              <p>
                This removes {source.name}, its conversation and your local notes. Copies in connected
                storage remain.
              </p>
              <button className="pink" onClick={remove}>
                Confirm delete
              </button>
              <button onClick={() => setDrawer('')}>Cancel</button>
            </>
          )}
          {drawer === 'library' && (
            <>
              {source && (
                <>
                  <div className="row">
                    <button onClick={() => menu('notes')}>
                      <NotebookPen />
                      Notes
                    </button>
                    <button onClick={() => ask('Summarize this PDF')}>
                      <BookOpen />
                      Overview
                    </button>
                    <button
                      onClick={() =>
                        download(
                          source.name,
                          [source.name, note, ...turns.map((t) => flatten(t, source.name))].join('\n\n'),
                        )
                      }
                    >
                      <Download />
                      Export
                    </button>
                  </div>
                  <div className="row">
                    <button onClick={() => prepare('finder')}>
                      <Files />
                      Browse pages
                    </button>
                    <button onClick={() => prepare('study')}>
                      <GraduationCap />
                      {study ? 'Chat' : 'Study mode'}
                    </button>
                  </div>
                  {import.meta.env.MODE === 'pages' && (
                    <section className="smart">
                      <button aria-pressed={semantic} onClick={toggleAI} disabled={!!busy}>
                        <Sparkles />
                        {semantic ? 'Disable semantic search' : 'Enable semantic search'}
                      </button>
                      <p>
                        MiniLM ranks related passages on this device. About 46 MB on first use. No text
                        leaves your browser.
                      </p>
                    </section>
                  )}
                  <p>
                    {semantic
                      ? 'Semantic + keyword ranking'
                      : source.semantic && health?.semanticSearch
                        ? 'Hybrid retrieval'
                        : 'Keyword retrieval'}{' '}
                    · {health?.generation === 'configured' ? 'Model configured' : 'Local excerpts'}
                  </p>
                </>
              )}
              <div className="row search">
                <Search />
                <input
                  placeholder="Find a PDF or question"
                  value={filter}
                  onChange={(e) => setFilter(e.target.value)}
                />
              </div>
              {source && recent.length > 1 && (
                <p>Check up to two other PDFs to ask the same question in each conversation.</p>
              )}
              {recent
                .filter((d) => d.name.toLowerCase().includes(filter.toLowerCase()))
                .map((d) => (
                  <div className="row doc" key={d.id}>
                    {source && d.id !== source.id && (
                      <input
                        type="checkbox"
                        aria-label={'Compare ' + d.name}
                        checked={compare.some((item) => item.id === d.id)}
                        onChange={(e) =>
                          setCompare(
                            e.target.checked
                              ? [...compare, d].slice(0, 2)
                              : compare.filter((item) => item.id !== d.id),
                          )
                        }
                      />
                    )}
                    <button onClick={() => reopen(d)} disabled={d.id === source?.id || !!busy}>
                      <FileText />
                      {d.name}
                    </button>
                  </div>
                ))}
              {!recent.length && <p>Your recent PDFs will appear here.</p>}
              {compare.length > 0 && (
                <button
                  className="pink"
                  onClick={() => {
                    setDrawer('');
                    setFull(false);
                    setPanel('chat');
                  }}
                >
                  Compare {compare.length + 1} PDFs
                </button>
              )}
              {filter &&
                turns
                  .filter((t) => flatten(t, source.name).toLowerCase().includes(filter.toLowerCase()))
                  .map((t, i) => (
                    <button
                      className="hit"
                      key={i}
                      onClick={() => {
                        setDrawer('');
                        if (t.claims.length) open(t.claims[0].citation);
                        else setQuestion(t.question);
                      }}
                    >
                      {flatten(t, source.name)}
                    </button>
                  ))}
            </>
          )}
          {source && (
            <CloudSync
              key={source.id}
              visible={drawer === 'notes'}
              source={source}
              note={note}
              status={ratings}
              restore={restore}
            />
          )}
          {drawer === 'notes' && (
            <>
              <textarea
                placeholder="Write a note…"
                value={note}
                onChange={(e) => notes(e.target.value)}
              />
              <p>Saved in this browser · {saved.length} starred</p>
              <NotebookSync source={source} note={note} status={ratings} restore={restore} />
              {turns
                .filter((t) => saved.includes(t.createdAt || t.question))
                .map((t, i) => (
                  <button
                    className="hit"
                    key={i}
                    onClick={() => {
                      setDrawer('');
                      if (t.claims.length) open(t.claims[0].citation);
                    }}
                  >
                    {flatten(t, source.name)}
                  </button>
                ))}
            </>
          )}
          {drawer === 'results' && (
            <>
              <p>{results[0]?.answer.question}</p>
              <table>
                <thead>
                  <tr>
                    <th>Document</th>
                    <th>Evidence & page</th>
                  </tr>
                </thead>
                <tbody>
                  {results.map(({ doc, answer }) => (
                    <tr key={doc.id}>
                      <th>{doc.name}</th>
                      <td>
                        <p>{answer.message}</p>
                        {answer.claims?.map(({ text, citation }, i) => (
                          <button key={i} onClick={() => reopen(doc, citation)}>
                            {text} · Page {citation.page}
                            <ArrowUpRight />
                          </button>
                        ))}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          )}
          {wait}
          {err}
        </div>
      </dialog>
    </div>
  );
}
