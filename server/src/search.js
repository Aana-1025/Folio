const stopWords = new Set((
  'a an and are as at be by can could did do does for from had has have how i if in is it its ' +
  'me my of on or our please should since so tell than that the their them then there these ' +
  'they this those to us was we were what when where which who will with would you your about ' +
  'afterward also get many much need happen happens take long receive got'
).split(' '));

const aliases = new Map([
  ['extend', 'extension'], ['extended', 'extension'], ['extending', 'extension'],
  ['bicycle', 'bike'], ['cancellation', 'cancel'], ['cancelled', 'cancel'], ['canceled', 'cancel'],
  ['returning', 'return'], ['returned', 'return'], ['picked', 'pickup'],
]);

function terms(text) {
  return (text.toLowerCase().normalize('NFKC').match(/[\p{L}\p{N}\p{M}]+/gu) ?? [])
    .filter((term) => !stopWords.has(term))
    .map((term) => {
      const singular = term.length > 4 ? term.replace(/ies$/u, 'y').replace(/(?<!s)s$/u, '') : term;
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
  const followUp = /^(and\b|what about\b|how about\b)|\b(it|they|that|those|them|its)\b/iu.test(question);
  return last?.status === 'answered' && (followUp || terms(question).length === 0)
    ? last.question
    : '';
}

export function retrieve(chunks, question, { previous = '', vector, limit = 5 } = {}) {
  if (!chunks.length) return [];
  const query = [...new Set(terms(question))];
  const history = [...new Set(terms(previous))].filter((term) => !query.includes(term));
  const records = chunks.map((chunk) => {
    const tokens = terms(chunk.text);
    return { chunk, counts: frequencies(tokens), length: tokens.length };
  });
  const average = records.reduce((sum, row) => sum + row.length, 0) / records.length || 1;
  const weights = new Map([...query, ...history].map((term) => {
    const df = records.filter(({ counts }) => counts.has(term)).length;
    return [term, Math.log(1 + (records.length - df + 0.5) / (df + 0.5))];
  }));

  const candidates = records.map(({ chunk, counts, length }) => {
    const matched = query.filter((term) => counts.has(term));
    const inherited = history.filter((term) => counts.has(term));
    const saturation = (term) => {
      const count = counts.get(term);
      return weights.get(term) * count * 2.2 / (count + 1.2 * (0.25 + 0.75 * length / average));
    };
    const score = matched.reduce((sum, term) => sum + saturation(term), 0) +
      inherited.reduce((sum, term) => sum + 0.28 * saturation(term), 0);
    const lexicalSupport = query.length
      ? matched.length >= Math.max(1, Math.ceil(query.length * 0.5))
      : inherited.length > 0;
    return { chunk, score, lexicalSupport, similarity: cosine(chunk.embedding, vector) };
  });

  const lexical = candidates.filter((row) => row.lexicalSupport).sort((a, b) => b.score - a.score);
  const semantic = candidates.filter((row) => row.similarity >= 0.48).sort((a, b) => b.similarity - a.similarity);
  const ranks = new Map();
  for (const list of [lexical, semantic]) {
    list.forEach((row, index) => ranks.set(row, (ranks.get(row) ?? 0) + 1 / (12 + index + 1)));
  }

  return [...ranks].sort((a, b) => b[1] - a[1]).slice(0, limit).map(([row]) => row.chunk);
}

export function extractEvidence(context, question, previous) {
  const query = new Set(terms(question));
  const history = new Set(terms(previous));
  const candidates = [];
  for (const [rank, chunk] of context.entries()) {
    // A period inside a time abbreviation should stay in the same excerpt.
    const sentences = chunk.text.replace(/\b([ap])\.m\./giu, '$1\uE000m\uE000')
      .match(/[^.!?]+(?:[.!?]+(?=\s|$)|$)|[^.!?]+[.!?]/gu) ?? [];
    for (const sentence of sentences) {
      const quote = sentence.replaceAll('\uE000', '.').trim();
      const tokens = new Set(terms(quote));
      const direct = [...query].filter((term) => tokens.has(term)).length;
      const inherited = [...history].filter((term) => tokens.has(term)).length;
      if (quote.length < 24 || (!direct && (query.size || !inherited))) continue;
      const score = direct + inherited * 0.24 - rank * 0.12;
      candidates.push({ quote, chunk, score, direct });
    }
  }
  candidates.sort((a, b) => b.score - a.score);
  const best = candidates[0];
  if (!best) return null;
  const minimumCoverage = Math.ceil(query.size * (previous ? 1 / 3 : 0.5));
  return best.direct >= minimumCoverage ? best : null;
}
