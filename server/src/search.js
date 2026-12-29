const stopWords = new Set(
  (
    'a an and are as at be by can could did do does for from had has have how i if in is it its ' +
    'me my of on or our please should since so tell than that the their them then there these ' +
    'they this those to us was we were what when where which who will with would you your about ' +
    'afterward also get many much need happen happens take long receive got last document say'
  ).split(' '),
);

const aliases = new Map([
  ['borrowed', 'loan'],
  ['began', 'begin'],
  ['goes', 'go'],
  ['included', 'include'],
  ['rent', 'loan'],
  ['rental', 'loan'],
  ['borrow', 'loan'],
  ['longer', 'extension'],
  ['keep', 'loan'],
  ['collect', 'pickup'],
  ['refund', 'refund'],
  ['refunded', 'refund'],
  ['price', 'cost'],
  ['costs', 'cost'],
  ['extend', 'extension'],
  ['extended', 'extension'],
  ['extending', 'extension'],
  ['bicycle', 'bike'],
  ['cancellation', 'cancel'],
  ['cancelled', 'cancel'],
  ['canceled', 'cancel'],
  ['returning', 'return'],
  ['returned', 'return'],
  ['picked', 'pickup'],
]);

function terms(text) {
  return (
    text
      .toLowerCase()
      .replace(/\bpick\s+up\b/g, 'pickup')
      .replace(/\bget (it|my money) back\b/g, 'refund')
      .normalize('NFKC')
      .match(/[\p{L}\p{N}\p{M}]+/gu) ?? []
  )
    .filter((term) => !stopWords.has(term))
    .map((term) => {
      const singular =
        term.length >= 4 && !/(us|is|ss|ous)$/u.test(term)
          ? term.replace(/ies$/u, 'y').replace(/(?<!s)s$/u, '')
          : term;
      return aliases.get(singular) ?? singular;
    });
}

function frequencies(tokens) {
  const counts = new Map();
  for (const token of tokens) counts.set(token, (counts.get(token) ?? 0) + 1);
  return counts;
}

function cosine(a, b) {
  if (!a || !b || a.length !== b.length) return -1;
  let dot = 0;
  let aa = 0;
  let bb = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    aa += a[i] ** 2;
    bb += b[i] ** 2;
  }
  return aa && bb ? dot / Math.sqrt(aa * bb) : -1;
}

export function contextualize(question, history) {
  const last = history.at(-1);
  const followUp = /^(and\b|what about\b|how about\b)|\b(it|they|that|those|them|its)\b/iu.test(
    question,
  );
  return last?.status === 'answered' && (followUp || terms(question).length === 0) ? last.question : '';
}

const indexes = new WeakMap();
function indexFor(chunks) {
  if (indexes.has(chunks)) return indexes.get(chunks);
  const df = new Map();
  const records = chunks.map((chunk) => {
    const tokens = terms(chunk.text),
      counts = frequencies(tokens);
    for (const key of counts.keys()) df.set(key, (df.get(key) || 0) + 1);
    return { chunk, counts, length: tokens.length };
  });
  const index = {
    records,
    df,
    average: records.reduce((sum, row) => sum + row.length, 0) / records.length || 1,
  };
  indexes.set(chunks, index);
  return index;
}

function queryTerms(question) {
  const result = new Set(terms(question));
  if (result.size > 1)
    for (const auxiliary of ['time', 'duration', 'amount', 'include']) {
      if (result.size > 1) result.delete(auxiliary);
    }
  return result;
}
export function retrieve(chunks, question, { previous = '', vector, limit = 5 } = {}) {
  if (!chunks.length) return [];
  const query = [...queryTerms(question)];
  const history = [...new Set(terms(previous))].filter((term) => !query.includes(term));
  const { records, df: frequency, average } = indexFor(chunks);
  const weights = new Map(
    [...query, ...history].map((term) => {
      const df = frequency.get(term) || 0;
      return [term, Math.log(1 + (records.length - df + 0.5) / (df + 0.5))];
    }),
  );

  const candidates = records.map(({ chunk, counts, length }) => {
    const matched = query.filter((term) => counts.has(term));
    const inherited = history.filter((term) => counts.has(term));
    const saturation = (term) => {
      const count = counts.get(term);
      return (weights.get(term) * count * 2.2) / (count + 1.2 * (0.25 + (0.75 * length) / average));
    };
    const score =
      matched.reduce((sum, term) => sum + saturation(term), 0) +
      inherited.reduce((sum, term) => sum + 0.28 * saturation(term), 0);
    const lexicalSupport = query.length
      ? matched.length >= Math.max(1, Math.ceil(query.length * 0.5))
      : inherited.length > 0;
    return { chunk, score, lexicalSupport, similarity: cosine(chunk.embedding, vector) };
  });

  const lexical = candidates.filter((row) => row.lexicalSupport).sort((a, b) => b.score - a.score);
  const semantic = candidates
    .filter((row) => row.similarity >= 0.48)
    .sort((a, b) => b.similarity - a.similarity);
  const ranks = new Map();
  for (const list of [lexical, semantic]) {
    list.forEach((row, index) => ranks.set(row, (ranks.get(row) ?? 0) + 1 / (12 + index + 1)));
  }

  return [...ranks]
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([row]) => row.chunk);
}

export function sentences(chunk) {
  // A PDF heading should never lend its keywords to the next sentence.
  return (chunk.blocks || [chunk.text])
    .flatMap((block) => block.split(/(?<=[.!?])\s+(?=[\p{Lu}\d])/u))
    .map((text) => text.trim())
    .filter((text) => text.length >= 4);
}

export function extractEvidence(context, question, previous) {
  const query = queryTerms(question);
  // Prefer the action over a generic object when the user asks where or about an extension.
  if (query.has('extension') && /longer/i.test(question)) {
    query.delete('loan');
    query.delete('bike');
  }
  if (query.has('pickup') && /^where/i.test(question)) query.delete('bike');
  const history = new Set(terms(previous));
  const asksCost = /\b(how much|cost|price)\b/i.test(question);
  const asksDuration = /\b(how long|duration)\b/i.test(question);
  const asksTime = /\b(what time|when|cutoff|deadline)\b/i.test(question);
  const candidates = [];
  for (const [rank, chunk] of context.entries()) {
    for (const quote of sentences(chunk)) {
      const tokens = new Set(terms(quote));
      const direct = [...query].filter((t) => tokens.has(t)).length;
      const inherited = [...history].filter((t) => tokens.has(t)).length;
      if (query.size ? !direct : !inherited) continue;
      if (!/[.!?]$/.test(quote) && chunk.blocks?.length > 1 && quote.length < 40 && !/\d/.test(quote))
        continue;
      if (
        asksCost &&
        !/(?:[$£€₹]\s?\d|\d+\s?(?:usd|eur|dollars?|rupees?)\b|\bfree\b|no charge)/i.test(quote)
      )
        continue;
      if (asksDuration && !/\b(?:minutes?|hours?|days?|weeks?|months?|years?)\b/i.test(quote)) continue;
      const timed =
        /\b(?:\d+:\d+|days?|hours?|minutes?|weeks?|months?|years?|monday|tuesday|wednesday|thursday|friday|saturday|sunday|before|after|within)\b/i.test(
          quote,
        );
      const coverage = query.size ? direct / query.size : 1;
      const located = /^where/i.test(question) && /\b(at|in|to|near|on)\b/i.test(quote);
      const score =
        (located ? 0.65 : 0) +
        direct +
        inherited * 0.3 +
        coverage +
        (asksTime && timed ? 0.65 : 0) -
        rank * 0.12;
      candidates.push({ quote, chunk, score, coverage });
    }
  }
  const best = candidates.sort((a, b) => b.score - a.score)[0];
  if (!best) return null;
  const threshold = previous ? 0.45 : query.size <= 2 ? 0.75 : 0.6;
  return best.coverage >= threshold ? best : null;
}

export function summarize(chunks) {
  const pages = new Set(),
    claims = [];
  for (const chunk of chunks) {
    if (pages.has(chunk.page)) continue;
    const quote = sentences(chunk).find((q) => q.length >= 24 && q.length <= 460 && /[.?!]$/.test(q));
    if (quote) {
      claims.push({ text: quote, citation: { quote, page: chunk.page } });
      pages.add(chunk.page);
    }
    if (claims.length === 5) break;
  }
  return claims;
}

export function suggestions(chunks) {
  const topics = chunks
    .flatMap((c) =>
      sentences(c)
        .filter((t) => t.length >= 15 && t.length < 200 && /[.!?]$/.test(t))
        .map((t) => t.match(/^(?:The |An? )?([\p{L}\d-]+(?: [\p{L}\d-]+){0,2})/iu)?.[1]),
    )
    .filter(Boolean);
  return [...new Set(topics)].slice(0, 3).map((t) => 'What does the document say about ' + t + '?');
}
