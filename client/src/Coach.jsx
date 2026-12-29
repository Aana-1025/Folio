import { useState, useEffect, useMemo, useRef } from 'react';
import { Sparkles, BookOpen } from 'lucide-react';
import { walkthrough, connections, tutor } from './coach';
import { cardsFor } from './deck';
export default function Coach({ quote, page, chunks, semantic, open, save, enable }) {
  const [ai, setAi] = useState(''),
    [busy, setBusy] = useState(''),
    [draft, setDraft] = useState(''),
    [notice, setNotice] = useState('');
  const [related, setRelated] = useState([]),
    [ranked, setRanked] = useState(false);
  const abort = useRef();
  const rows = useMemo(() => connections(quote, page, chunks), [quote, page, chunks]);
  const card = useMemo(() => cardsFor([{ page, text: quote }])[0], [page, quote]);
  useEffect(() => {
    let active = true;
    if (globalThis.LanguageModel?.availability)
      globalThis.LanguageModel.availability()
        .then((v) => {
          if (active) setAi(v);
        })
        .catch(() => {});
    if (semantic && rows.length)
      import('./pages')
        .then(async ({ rank }) => {
          const scores = await rank(
            quote,
            rows.map((r) => r.quote),
          );
          if (!active) return;
          setRelated(
            [...rows].sort(
              (a, b) => b.score - a.score + 5 * (scores.get(b.quote) - scores.get(a.quote)),
            ),
          );
          setRanked(true);
        })
        .catch(() => {});
    return () => {
      active = false;
      abort.current?.abort();
    };
  }, [quote, rows, semantic]);
  async function generate(style) {
    const controller = new AbortController();
    abort.current = controller;
    setBusy('Preparing local model…');
    setNotice('');
    setDraft('');
    try {
      const result = await tutor(quote, style, controller.signal, setBusy);
      if (result) setDraft(result);
      else setNotice('I couldn’t verify that wording. Use the source breakdown below.');
    } catch {
      setNotice('Local writing stopped. Your source breakdown is still here.');
    } finally {
      setBusy('');
    }
  }
  return (
    <section className="coach">
      <div className="studyrow">
        <button className="cite" onClick={() => open({ page, quote })}>
          <BookOpen />
          Page {page}
        </button>
        <button onClick={() => save({ page, quote })}>Save original</button>
      </div>
      <blockquote>{quote}</blockquote>
      {ai && ai !== 'unavailable' && quote.length <= 2800 && (
        <div className="tutor">
          <p>
            {ai === 'available'
              ? 'Write an explanation with the AI on this device.'
              : 'Your browser may download its on-device AI model (several GB).'}{' '}
            Check the result against the original.
          </p>
          {busy ? (
            <button onClick={() => abort.current.abort()}>{busy} · Cancel</button>
          ) : (
            <div className="studyrow">
              <button className="pink" onClick={() => generate('simple')}>
                <Sparkles />
                Explain simply
              </button>
              <button onClick={() => generate('steps')}>Step by step</button>
            </div>
          )}
          {draft && (
            <div className="fact" role="status">
              <b>AI explanation · check against page {page}</b>
              <p>{draft}</p>
            </div>
          )}
          {notice && <p role="status">{notice}</p>}
        </div>
      )}
      <h3>Reading guide</h3>
      {walkthrough(quote).map(({ label, line }, i) => (
        <div className="fact" key={i}>
          <b>{label}</b>
          <p>{line}</p>
        </div>
      ))}
      {card && (
        <details className="fact">
          <summary>Check your understanding</summary>
          <p>{card.prompt}</p>
          <details>
            <summary>Reveal answer</summary>
            <b>{card.answer}</b>
          </details>
        </details>
      )}
      {!semantic && import.meta.env.MODE === 'pages' && rows.length > 0 && (
        <button className="linkmodel" onClick={enable}>
          <Sparkles />
          Find connections with MiniLM · 46 MB
        </button>
      )}
      {rows.length > 0 && <h3>{ranked ? 'Connections found with MiniLM' : 'More from your PDF'}</h3>}
      {(ranked ? related : rows).slice(0, 2).map((r) => (
        <div className="fact" key={r.quote}>
          <b>{r.label}</b>
          <p>{r.quote}</p>
          <button onClick={() => open(r)}>Page {r.page} ↗</button>
        </div>
      ))}
    </section>
  );
}
