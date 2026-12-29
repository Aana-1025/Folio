import { useState, useEffect, useMemo, useRef } from 'react';
import { Sparkles, BookOpen } from 'lucide-react';
import { walkthrough, connections, tutor } from './coach';
import { portable, faithful, explainParts, joinWords, findDetail } from './portable';
import { cardsFor } from './deck';
export default function Coach({ quote, question, page, chunks, semantic, open, save, enable }) {
  const [highlight, setHighlight] = useState(null);
  const passage = joinWords(quote);
  const [ai, setAi] = useState(''),
    [busy, setBusy] = useState(''),
    [draft, setDraft] = useState(''),
    [notice, setNotice] = useState('');
  const [related, setRelated] = useState([]),
    [ranked, setRanked] = useState(false);
  const [engine, setEngine] = useState('');
  const [choice, setChoice] = useState('');
  const native = ai === 'available' || ai === 'downloadable' || ai === 'downloading';
  const useNative = native && (choice ? choice === 'native' : ai === 'available');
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
    setHighlight(null);
    setNotice('');
    setDraft('');
    try {
      if (useNative) {
        const result = await tutor(quote, style, controller.signal, setBusy);
        if (result) {
          setDraft(result);
          setEngine('AI explanation');
        } else setNotice('I couldn’t verify that wording. Use the source breakdown below.');
      } else {
        const result = await portable(passage, style, controller.signal, setBusy);
        const usable = faithful(result, passage) && result.toLowerCase() !== passage.toLowerCase();
        const detail = explainParts(quote, style);
        if (usable) {
          const simple =
            style === 'simple' && walkthrough(result).length > 1 ? explainParts(result, style) : result;
          setDraft(style === 'steps' && detail !== quote ? result + '\n\n' + detail : simple);
          setEngine('AI explanation · FLAN-T5');
        } else {
          const match =
            question &&
            findDetail(passage, await portable(passage, style, controller.signal, setBusy, question));
          setHighlight(match || null);
          setDraft(detail);
          setEngine(match ? 'AI highlight · source-based explanation' : 'Source-based explanation');
          setNotice(
            match
              ? 'FLAN-T5 picked the highlighted words for your question. The guide uses the original passage.'
              : 'I kept the original wording where a rewrite could change the meaning.',
          );
        }
      }
    } catch {
      if (controller.signal.aborted) setNotice('Stopped.');
      else {
        setNotice('The local model could not load. Try again or use this reading guide.');
        setEngine('Source-based explanation');
        setDraft(explainParts(quote, style));
      }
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
      <blockquote>
        {highlight ? (
          <>
            {highlight.left}
            <mark>{highlight.span}</mark>
            {highlight.right}
          </>
        ) : (
          quote
        )}
      </blockquote>
      {quote.length <= 2800 && (
        <div className="tutor">
          {native && (
            <label>
              On-device model
              <select
                disabled={!!busy}
                value={useNative ? 'native' : 'portable'}
                onChange={(e) => {
                  setChoice(e.target.value);
                  setHighlight(null);
                  setDraft('');
                  setNotice('');
                }}
              >
                <option value="portable">FLAN-T5</option>
                <option value="native">Browser AI</option>
              </select>
            </label>
          )}
          <p>
            {useNative
              ? ai === 'available'
                ? 'Your browser’s AI is ready.'
                : 'Your browser may download several GB.'
              : 'FLAN-T5 · up to 120 MB on first use.'}{' '}
            Your text stays on this device.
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
              <b>
                {engine} · check against page {page}
              </b>
              <p className="draft">{draft}</p>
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
