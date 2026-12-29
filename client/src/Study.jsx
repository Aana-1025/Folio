import { useMemo, useState } from 'react';
import {
  GraduationCap,
  Layers,
  BookOpen,
  NotebookPen,
  ArrowUpRight,
  RotateCcw,
  Check,
  ChevronRight,
  CheckCircle2,
  Plus,
  Sparkles,
} from 'lucide-react';
import { summarize } from '../../server/src/search.js';
import { cardsFor, choicesFor, sameAnswer } from './deck';
import './study.css';

function Recall({ explain, deck, quiz, status, rate, open, save }) {
  const [items, setItems] = useState(() => deck.slice(0, quiz ? 10 : 40));
  const [position, setPosition] = useState(0),
    [missed, setMissed] = useState([]),
    [guess, setGuess] = useState(null);
  const [typed, setTyped] = useState(''),
    [round, setRound] = useState(0);
  const card = items[position];
  const shown = guess !== null;
  const options = useMemo(() => (card && quiz ? choicesFor(card, deck) : []), [card, deck, quiz]);
  function start(cards) {
    setItems(cards);
    setPosition(0);
    setMissed([]);
    setGuess(null);
    setTyped('');
  }
  function next(ok) {
    rate(card, ok);
    if (!ok) setMissed((old) => [...old, card]);
    setPosition((i) => i + 1);
    setGuess(null);
    setTyped('');
  }
  function answer(v) {
    if (!shown) setGuess(sameAnswer(v, card.answer));
  }
  if (!items.length) return <p>No complete sentences here yet. Try a different page range.</p>;
  if (!card)
    return (
      <section className="studycard">
        <GraduationCap />
        <h2>
          {items.length - missed.length} / {items.length} {quiz ? 'correct' : 'remembered'}
        </h2>
        <p>{missed.length ? 'Let’s give the tricky ones another look.' : 'You’ve finished this set.'}</p>
        {missed.length > 0 && (
          <button className="pink" onClick={() => start(missed)}>
            Review missed ({missed.length})
          </button>
        )}
        <button onClick={() => start(items)}>
          <RotateCcw />
          Repeat set
        </button>
        {deck.length > (quiz ? 10 : 40) && (
          <button
            onClick={() => {
              const n = quiz ? 10 : 40;
              const r = (round + 1) % Math.ceil(deck.length / n);
              const i = r * n;
              setRound(r);
              start(deck.slice(i, i + n));
            }}
          >
            Next set <ChevronRight />
          </button>
        )}
      </section>
    );
  return (
    <>
      <div className="meter">
        <span>
          {quiz ? 'Question' : 'Card'} {position + 1} of {items.length}
        </span>
        <span>
          {quiz
            ? position - missed.length + ' correct'
            : status[card.id] === true
              ? 'Learned'
              : status[card.id] === false
                ? 'Review'
                : 'New card'}
        </span>
      </div>
      <progress value={position} max={items.length} />
      <section className="studycard">
        <span className="eyeline">
          <Sparkles /> {quiz ? 'Complete the sentence' : 'Fill in the blank'}
        </span>
        <h3>{card.prompt}</h3>
        {!shown &&
          (!quiz ? (
            <button className="pink" onClick={() => setGuess(true)}>
              Reveal answer
            </button>
          ) : options.length ? (
            <div className="choices">
              {options.map((v) => (
                <button key={v} onClick={() => answer(v)}>
                  {v}
                </button>
              ))}
            </div>
          ) : (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                answer(typed);
              }}
            >
              <input
                aria-label="Your answer"
                placeholder="Type the missing words"
                value={typed}
                onChange={(e) => setTyped(e.target.value)}
              />
              <button disabled={!typed.trim()}>Check</button>
            </form>
          ))}
        {shown && (
          <div className="solution" role="status">
            <strong>
              {quiz ? (guess ? 'Correct! ' : 'Take another look. ') : ''}
              {card.answer}
            </strong>
            <p>{card.quote}</p>
            <div className="studyrow">
              <button className="cite" onClick={() => open(card)}>
                Page {card.page}
                <ArrowUpRight />
              </button>
              <button onClick={() => explain(card)}>
                <Sparkles />
                Explain
              </button>
              <button onClick={() => save(card)}>
                <Plus />
                Note
              </button>
            </div>
            <div className="studyrow">
              {!quiz && (
                <button onClick={() => next(false)}>
                  <RotateCcw />
                  Review again
                </button>
              )}
              <button className="pink" onClick={() => next(guess)}>
                {quiz ? (position + 1 === items.length ? 'See score' : 'Next question') : 'Got it'}
                <Check />
              </button>
            </div>
          </div>
        )}
      </section>
      {!shown && (
        <button onClick={() => (quiz ? setGuess(false) : next(false))}>
          {quiz ? 'Show answer and mark missed' : 'Skip for review'}
        </button>
      )}
    </>
  );
}

export default function Study({ explain, chunks, source, open, save, status, rate, tab, setTab }) {
  const [style, setStyle] = useState('quick'),
    [first, setFirst] = useState(1),
    [last, setLast] = useState(source.pageCount),
    [review, setReview] = useState(null);
  const slice = useMemo(
    () => chunks.filter((c) => c.page >= first && c.page <= last),
    [chunks, first, last],
  );
  const deck = useMemo(() => cardsFor(slice), [slice]);
  const highlights = useMemo(() => summarize(slice, style), [slice, style]);
  const missed = deck.filter((c) => status[c.id] === false);
  const pages = Array.from({ length: source.pageCount }, (_, i) => i + 1);
  const learned = deck.filter((c) => status[c.id] === true).length;
  return (
    <div className="study">
      <div className="studyrow switcher">
        {[
          ['Overview', BookOpen],
          ['Flashcards', Layers],
          ['Quiz', GraduationCap],
        ].map(([name, Icon]) => (
          <button
            key={name}
            aria-pressed={tab === name}
            onClick={() => {
              setTab(name);
              setReview(null);
            }}
          >
            <Icon />
            {name}
          </button>
        ))}
      </div>
      <div className="studyrow range">
        <label>
          Pages{' '}
          <select
            aria-label="From page"
            value={first}
            onChange={(e) => {
              setFirst(+e.target.value);
              setReview(null);
            }}
          >
            {pages
              .filter((n) => n <= last)
              .map((n) => (
                <option key={n}>{n}</option>
              ))}
          </select>{' '}
          to{' '}
          <select
            aria-label="Through page"
            value={last}
            onChange={(e) => {
              setLast(+e.target.value);
              setReview(null);
            }}
          >
            {pages
              .filter((n) => n >= first)
              .map((n) => (
                <option key={n}>{n}</option>
              ))}
          </select>
        </label>
        <span>
          <CheckCircle2 /> {learned}/{deck.length} learned
        </span>
      </div>
      {tab === 'Overview' ? (
        <>
          <div className="studyrow options">
            {['quick', 'detailed', 'revision'].map((k) => (
              <button key={k} aria-pressed={style === k} onClick={() => setStyle(k)}>
                {k === 'revision' ? 'Revision notes' : k}
              </button>
            ))}
          </div>
          <p className="studyhint">
            {style === 'revision'
              ? 'Try recalling each missing detail before opening the answer.'
              : 'Selected key passages across your page range.'}
          </p>
          {style === 'revision'
            ? deck.map((c) => (
                <details key={c.id} className="fact">
                  <summary>{c.prompt}</summary>
                  <b>{c.answer}</b>
                  <p>{c.quote}</p>
                  <button onClick={() => open(c)}>Page {c.page} ↗</button>
                  <button onClick={() => save(c)}>Save to notes</button>
                </details>
              ))
            : highlights.map(({ text, citation }, i) => (
                <div className="fact" key={i}>
                  <p>{text}</p>
                  <div className="studyrow">
                    <button onClick={() => open(citation)}>
                      <BookOpen />
                      Page {citation.page}
                      <ArrowUpRight />
                    </button>
                    <button onClick={() => explain(citation)}>Explain</button>
                    <button title="Add to notebook" onClick={() => save(citation)}>
                      <NotebookPen />
                      Save
                    </button>
                  </div>
                </div>
              ))}
          {!(style === 'revision' ? deck : highlights).length && <p>Try a page with more text.</p>}
        </>
      ) : (
        <>
          <Recall
            explain={explain}
            key={[tab, first, last, Boolean(review)].join('-')}
            deck={review || deck}
            quiz={tab === 'Quiz'}
            status={status}
            rate={rate}
            open={open}
            save={save}
          />
          {(review || missed.length > 0) && (
            <button onClick={() => setReview(review ? null : missed)}>
              {review ? 'All cards' : 'Practice previous misses (' + missed.length + ')'}
            </button>
          )}
        </>
      )}
    </div>
  );
}
