const stopWords = new Set(
  (
    'a an and are as at be by can could did do does for from had has have how i if in is it its ' +
    'me my of on or our please should since so tell than that the their them then there these ' +
    'they this those to us was we were what when where which who will with would you your about ' +
    'afterward also get many much need happen happens take takes long receive got last document say done'
  ).split(' '),
);

const aliases = new Map([
  ['used', 'use'],
  ['masked', 'mask'],
  ['masking', 'mask'],
  ['percentage', 'percent'],
  ['trained', 'train'],
  ['training', 'train'],
  ['launched', 'launch'],
  ['identification', 'id'],
  ['bring', 'show'],
  ['renewed', 'renew'],
  ['renewal', 'renew'],
  ['closing', 'close'],
  ['closed', 'close'],
  ['charge', 'fee'],
  ['goe', 'go'],
  ['returned', 'return'],
  ['rented', 'loan'],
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

  ['picked', 'pickup'],
]);

export function terms(text) {
  return (
    text
      .replace(/(\p{Ll})-\s+(?=\p{Ll})/gu, '$1')
      .replace(/([a-z])([A-Z]{2,})\b/g, '$1 $2')
      .replace(/([A-Z]{2,})(LARGE|BASE|SMALL)\b/g, '$1 $2')
      .replace(/(\d)%/g, '$1 percent')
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
  if (!followUp && terms(question).length) return '';
  if (last?.status !== 'answered') return '';
  const hints = [last.question];
  for (let i = history.length - 2; i >= 0 && hints.length < 3; i--) {
    if (
      history[i].status !== 'answered' ||
      !/(?:^and |what about|how about|\bit\b|\bthey\b|\bthem\b)/i.test(hints.at(-1))
    )
      break;
    hints.push(history[i].question);
  }
  return hints.join(' ');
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
  if (result.size > 1) result.delete('do');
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
    .flatMap((block) => block.split(/(?<=[.!?]\d{1,2}|[.!?])\s+(?=[\p{Lu}\d])/u))
    .map((text) => text.trim())
    .filter((text) => text.length >= 4);
}

const money = /[$£€₹]\s?\d|\d+\s?(?:usd|eur|dollars?|rupees?)\b|\bfree\b|no charge|waived/i;
const lengthUnit = /\b(?:seconds?|minutes?|hours?|days?|weeks?|months?|years?)\b/i;
const time =
  /\b(?:\d+:\d+|days?|hours?|minutes?|weeks?|months?|years?|monday|tuesday|wednesday|thursday|friday|saturday|sunday|before|after|within|\d+\s?[ap]m)\b/i;
const contrasts = [
  ['weekday', 'weekend'],
  ['undergraduate', 'graduate'],
  ['before', 'after'],
  ['maximum', 'minimum'],
  ['inbound', 'outbound'],
  ['morning', 'evening'],
];
const hintWords = new Set([
  'loan',
  'available',
  'time',
  'cost',
  'fee',
  'hour',
  'day',
  'week',
  'month',
  'year',
  'per',
  'show',
  'id',
  'open',
  'close',
  'pm',
  'am',
  'get',
  'have',
  'allow',
  'allowed',
  'may',
  'apply',
  'applies',
  'policy',
  'rule',
  'rate',
  'period',
  'limit',
  'deadline',
  'cutoff',
  'maximum',
  'minimum',
  'during',
  'before',
  'after',
  'only',
  'final',
  'exam',
  'return',
  'include',
  'pay',
  'renew',
  'use',
  'require',
  'required',
  'price',
  'fee',
  'id',
  'day',
  'each',
  'per',
  'long',
  'from',
  'until',
  'more',
  'than',
  'less',
  'cheaper',
  'cheapest',
  'difference',
  'between',
  'compare',
  'versus',
  'vs',
  'different',
  'expensive',
  'both',
]);
const broad = new Map([
  ['equipment', ['laptop', 'camera', 'tablet', 'projector', 'computer', 'charger', 'helmet']],
  ['vehicle', ['bus', 'car', 'van', 'truck']],
  ['device', ['laptop', 'phone', 'tablet']],
]);
function evidence(row) {
  return { text: row.quote, citation: { page: row.chunk.page, quote: row.quote } };
}

export function passages(chunks) {
  const seen = new Set(),
    rows = [];
  for (const chunk of chunks)
    for (const quote of sentences(chunk)) {
      if (seen.has(quote) || quote.length > 800 || !/[a-z\p{L}]/iu.test(quote)) continue;
      if (
        !/[.!?]$/.test(quote) &&
        chunk.blocks?.length > 1 &&
        quote.length < 40 &&
        !/\d/.test(quote) &&
        !quote.includes('--')
      )
        continue;
      seen.add(quote);
      rows.push({ quote, chunk, tokens: new Set(terms(quote)) });
    }
  return rows;
}

function rankRows(rows, question, previous, similarities) {
  const query = queryTerms(question);
  const history = new Set(terms(previous));
  if (query.has('extension') && /longer/i.test(question)) {
    query.delete('loan');
    query.delete('bike');
  }
  if (query.has('pickup') && /^where/i.test(question)) query.delete('bike');
  const asksCost = /\b(how much|cost|price)\b/i.test(question);
  const duration = /\b(how long|duration)\b/i.test(question);
  const asksTime = /\b(what time|when|cutoff|deadline)\b/i.test(question);
  const numeric = [...query].filter((t) => /^\d+$/.test(t));
  const topics = [...query].filter((t) => !hintWords.has(t) && !/^\d+$/.test(t));
  const countPhrase = question
    .match(
      /\bhow many ((?:[\p{L}-]+ ){1,3}?[\p{L}-]+?)(?=\s+(?:are|is|were|was|do|does|did|can|should|have|has|will|may|must|could)\b|[?.!]|$)/iu,
    )?.[1]
    ?.toLowerCase();
  const candidates = [];
  const conditionTerms = terms(question.match(/\b(?:during|except for) (.+)$/i)?.[1] || '');
  const known = new Set(rows.flatMap((r) => [...r.tokens]));
  for (const row of rows) {
    const { quote, tokens } = row;
    if (
      contrasts.some(
        ([a, b]) =>
          (query.has(a) && !tokens.has(a) && tokens.has(b)) ||
          (query.has(b) && !tokens.has(b) && tokens.has(a)),
      )
    )
      continue;
    const dimension =
      /\b(?:feet|foot|meters?|metres?|miles?|cm|mm|km|inches|yards?)\s+(?:long|wide|high|tall|in length)\b/i.test(
        quote,
      );
    if ((asksCost && !money.test(quote)) || (duration && !lengthUnit.test(quote) && !dimension))
      continue;
    if (query.has('percent') && !tokens.has('percent')) continue;
    if ((question.match(/--[\w-]+/g) || []).some((flag) => !quote.includes(flag))) continue;
    if (
      query.has('git') &&
      (!/^git /i.test(quote) || [...query].some((t) => !hintWords.has(t) && !tokens.has(t)))
    )
      continue;
    const matches = (t) =>
      tokens.has(t) ||
      [...broad].some(
        ([category, list]) =>
          tokens.has(category) &&
          list.includes(t) &&
          /\b(?:renew|must|cannot|never|all|prohibited)/i.test(quote),
      );
    const inherited = [...history].filter(matches).length;
    const direct = [...query].filter(matches).length;
    const anchors = topics.filter(matches);
    const semantic = similarities?.get(quote) || 0;
    if (query.size ? !direct : !inherited) continue;
    if (topics.length && !anchors.length) continue;
    if (
      topics.length === 2 &&
      anchors.length === 1 &&
      topics.some((t) => !matches(t) && !known.has(t)) &&
      (!previous || asksCost)
    )
      continue;
    if (query.has('renew') && !tokens.has('renew')) continue;
    if (
      (query.has('weekend') || query.has('weekday')) &&
      !tokens.has('weekend') &&
      !tokens.has('weekday')
    )
      continue;
    // A named condition cannot be dropped in order to get a better match.
    if (conditionTerms.some((t) => !tokens.has(t))) continue;
    if (
      previous &&
      /\b(it|they|them|its)\b/i.test(question) &&
      history.size &&
      !inherited &&
      !anchors.length
    )
      continue;
    const coverage = query.size ? direct / query.size : 1;
    const exactSubject = topics.length && anchors.length === topics.length;
    const threshold = previous ? 0.45 : query.size <= 2 ? 0.75 : 0.6;
    const collective =
      /^(?:both|all|every)\b/i.test(quote) && anchors.length >= 2 && anchors.length >= topics.length - 1;
    const qualified =
      collective ||
      (exactSubject &&
        (duration ||
          numeric.length ||
          asksCost ||
          query.has('id') ||
          query.has('renew') ||
          query.has('weekend') ||
          query.has('weekday')));
    if (coverage < threshold && !qualified && (semantic < 0.67 || topics.length > anchors.length))
      continue;
    const score =
      (/^where/i.test(question) && /\btake[s]? place\b/i.test(quote) ? 1 : 0) +
      (countPhrase && quote.toLowerCase().includes(countPhrase) && /\d/.test(quote) ? 3 : 0) +
      (duration && dimension ? 3 : 0) +
      (query.has('percent') && quote.includes('%') ? 2 : 0) +
      (/\bhow many\b/i.test(question) && /\d/.test(quote) ? 0.6 : 0) +
      direct +
      anchors.length * 1.3 +
      Math.min(3, inherited) * 0.32 +
      coverage +
      (asksTime && time.test(quote) ? 0.7 : 0) +
      (/^where/i.test(question) && /\b(at|in|to|near|on)\b/i.test(quote) ? 0.65 : 0) +
      ((duration || numeric.length) &&
      /\b(during|except|only if|unless)\b/i.test(quote) &&
      !query.has('during')
        ? -2
        : 0) +
      semantic * 1.4;
    candidates.push({ ...row, score, semantic, countPhrase });
  }
  return candidates.sort((a, b) => b.score - a.score);
}

function comparison(rows, question) {
  const prices =
    /\b(cheaper|cheapest|more expensive|compare|difference|both|versus|vs)\b/i.test(question) ||
    (/\band\b/i.test(question) && moneyIntent(question));
  if (!prices) return;
  const clock = /\b(close|closing|open|opening|time|hours)\b/i.test(question);
  const query = [...new Set(terms(question))].filter((t) => !hintWords.has(t));
  const matches = rows
    .filter(
      (r) =>
        query.some((t) => r.tokens.has(t)) &&
        (!clock || query.length <= 1 || query.filter((t) => r.tokens.has(t)).length >= 2),
    )
    .map((r) => {
      const m = clock
        ? r.quote.match(/\b(\d{1,2})(?::(\d\d))?\s*([ap])\.?m/i)
        : r.quote.match(/([$£₹€])\s*(\d+(?:\.\d+)?)/);
      if (!m) return null;
      if (
        (r.quote.match(clock ? /\b\d{1,2}(?::\d\d)?\s*[ap]\.?m/gi : /[$£₹€]\s*\d/g) || []).length !== 1
      )
        return null;
      const value = clock
        ? ((+m[1] % 12) + (m[3].toLowerCase() === 'p' ? 12 : 0)) * 60 + Number(m[2] || 0)
        : Number(m[2]);
      return { r, value, unit: clock ? 'minutes' : m[1] + (r.quote.match(/\bper \w+/i)?.[0] || '') };
    })
    .filter(Boolean);
  if (matches.length !== 2) return;
  let [a, b] = matches.sort((a, b) => a.value - b.value);
  if (a.unit !== b.unit || !query.some((t) => a.r.tokens.has(t) && b.r.tokens.has(t))) return;
  if (query.some((t) => !a.r.tokens.has(t) && !b.r.tokens.has(t))) return;
  const diff = Number((b.value - a.value).toFixed(2));
  const gap = clock
    ? diff % 60
      ? diff + ' minutes'
      : diff / 60 + (diff === 60 ? ' hour' : ' hours')
    : a.unit[0] + diff;
  return {
    message: !diff
      ? 'Both values are equal.'
      : clock
        ? 'The times differ by ' + gap + '.'
        : 'The first option costs ' + gap + ' less.',
    claims: [evidence(a.r), evidence(b.r)],
  };
}
function moneyIntent(q) {
  return /\b(cost|fee|price|how much|membership)\b/i.test(q);
}

export function answerFromPassages(chunks, question, previous, similarities) {
  const rows = passages(chunks);
  const compared = comparison(rows, question);
  if (compared) return compared;
  const ranked = rankRows(rows, question, previous, similarities);
  const best = ranked[0];
  if (!best) {
    const nearest =
      similarities &&
      rows
        .filter((r) => similarities.has(r.quote))
        .sort((a, b) => similarities.get(b.quote) - similarities.get(a.quote))[0];
    if (nearest && similarities.get(nearest.quote) > 0.56) return { related: evidence(nearest) };
    return;
  }
  const query = queryTerms(question);
  const selected = [best];
  const facets = [...query].filter((t) => !hintWords.has(t) && !/^\d+$/.test(t));
  const fee = query.has('fee') && query.has('late') && !query.has('cancel');
  if (fee && !query.has('maximum') && !/during/i.test(question)) {
    for (const r of rows)
      if (
        r !== best &&
        r.tokens.has('late') &&
        r.tokens.has('fee') &&
        money.test(r.quote) &&
        !r.tokens.has('cancel') &&
        selected.length < 4
      )
        selected.push(r);
  }
  if (
    /\b(how long|duration|hours?|days?)\b/i.test(question) &&
    !/\b(during|except|when|if)\b/i.test(question)
  ) {
    for (const r of ranked.slice(1))
      if (
        /\b(during|except|unless|only if)\b/i.test(r.quote) &&
        facets.some((t) => r.tokens.has(t)) &&
        selected.length < 3
      )
        selected.push(r);
  }
  const mismatched = [...query].filter((t) => /^\d+$/.test(t) && !best.tokens.has(t));
  const per = question.match(/\bper (month|week|year|day|hour)\b/i)?.[1];
  let message;
  if (mismatched.length && /^(is|are|can|do|does|will)\b/i.test(question))
    message = 'I found a different figure in the PDF.';
  if (per && !best.tokens.has(per.toLowerCase())) message = 'The PDF gives a different billing period.';
  if (query.has('renew') && /\b(cannot|may not|never|not permitted)\b/i.test(best.quote))
    message = 'No. The restriction applies to this type of item.';
  if (!message && selected.length === 1 && facets.length && /\d/.test(best.quote)) {
    const alternative = ranked.find(
      (r) =>
        r !== best &&
        r.score >= best.score - 0.1 &&
        /\d/.test(r.quote) &&
        facets.every((t) => r.tokens.has(t)) &&
        r.quote.replace(/\d+/g, '#') === best.quote.replace(/\d+/g, '#'),
    );
    if (alternative) {
      selected.push(alternative);
      message = 'These passages give conflicting figures. Check both sources.';
    }
  }
  if (
    !message &&
    best.countPhrase &&
    /\d/.test(best.quote) &&
    best.quote.toLowerCase().includes(best.countPhrase)
  ) {
    for (const row of ranked.slice(1)) {
      if (selected.length >= 3) break;
      if (
        row.chunk.page === best.chunk.page ||
        !/\d/.test(row.quote) ||
        !row.quote.toLowerCase().includes(best.countPhrase)
      )
        continue;
      if (facets.every((t) => row.tokens.has(t)) && !selected.includes(row)) selected.push(row);
    }
    if (selected.length > 1) message = 'I found several counts. Check which context you mean.';
  }
  if (selected.length > 1 && !message) message = 'Read these rules together.';
  return { claims: selected.map(evidence), message };
}

// Rank facts across the full document, then spread the budget across page ranges.
export function keyFacts(chunks) {
  const rows = passages(chunks).filter((r) => r.quote.length >= 12 && r.quote.length <= 420);
  const counts = frequencies(rows.flatMap((r) => [...r.tokens]));
  return rows
    .map((row) => {
      const { quote, tokens } = row;
      const importance =
        [...tokens].reduce((sum, t) => sum + Math.log(1 + counts.get(t)), 0) / Math.max(1, tokens.size);
      const priority =
        importance +
        (/\d|[$£€₹]/.test(quote) ? 1 : 0) +
        (/\b(never|unless|cannot|except|during|must|however|only|waived|conclude|results?|therefore|requires?|defined|means|found)\b/i.test(
          quote,
        )
          ? 2
          : 0) +
        (/[.!?]$/.test(quote) ? 1 : 0);
      return { ...row, priority };
    })
    .sort((a, b) => b.priority - a.priority);
}
export function summarize(chunks, style = 'quick') {
  const ranked = keyFacts(chunks);
  const pages = [...new Set(ranked.map((r) => r.chunk.page))].sort((a, b) => a - b);
  const limit =
    style === 'detailed' ? Math.min(150, pages.length * 2 + 3) : style === 'revision' ? 24 : 8;
  const selected = new Set();
  const bins = Math.min(limit, pages.length);
  for (let i = 0; i < bins; i++) {
    const start = pages[Math.floor((i * pages.length) / bins)],
      end = pages[Math.floor(((i + 1) * pages.length) / bins)] ?? Infinity;
    const best = ranked.find((r) => r.chunk.page >= start && r.chunk.page < end);
    if (best) selected.add(best);
  }
  for (const r of ranked) {
    if (selected.size >= limit) break;
    selected.add(r);
  }
  return [...selected].sort((a, b) => a.chunk.page - b.chunk.page).map(evidence);
}

export function suggestions(chunks) {
  const options = new Map();
  for (const { quote, chunk } of keyFacts(chunks)) {
    const match = quote.match(
      /^((?:The |A |An )?[\p{L} -]{2,45}?) (is|are|must|can|may|costs?|closes?|opens?|lasts?|begins?|ends?|includes?|requires?|means?)\s+(.+)/iu,
    );
    if (
      !match ||
      options.has(chunk.page) ||
      /\p{L}-\s+\p{Ll}/u.test(match[1]) ||
      /^(?:(?:the |all of the )?results?|doing so|then|the above|for|one|ground truth|which|former|latter|there|length|the only|git |when|where|this|these|our|that|such|each|it|they|those)(?: |$)/i.test(
        match[1],
      )
    )
      continue;
    const [, subject, verb, rest] = match;
    if (/\b(?:what|which|where|when|how|who|that)\b/i.test(subject) || subject.split(' ').length > 5)
      continue;
    const topic = subject.replace(/^(The|A|An|[A-Z][a-z]+s|[A-Z][a-z]+(?= [a-z]))\b/, (c) =>
      c.toLowerCase(),
    );
    const action = verb.replace(/s$/, '');
    let q;
    if (/^(open|close|begin|end)$/.test(action))
      q = 'When ' + (verb.endsWith('s') ? 'does ' : 'do ') + topic + ' ' + action + '?';
    else if (action === 'cost')
      q = 'How much ' + (verb.endsWith('s') ? 'does ' : 'do ') + topic + ' cost?';
    else if (action === 'last')
      q = 'How long ' + (verb.endsWith('s') ? 'does ' : 'do ') + topic + ' last?';
    else if (/^(must|may|can)$/.test(verb)) {
      const passive = rest.match(/^be ([a-z]+ed)\b/i);
      if (passive) {
        const lead = time.test(rest) ? 'When' : /\b(?:at|in|to|near)\b/i.test(rest) ? 'Where' : 'How';
        q = lead + ' ' + verb + ' ' + topic + ' be ' + passive[1] + '?';
      } else {
        const action = rest.match(
          /^(show|bring|provide|submit|pay|borrow|carry|wear|present|use|request|return|include|complete)\b/i,
        );
        if (!action) continue;
        q = 'What ' + verb + ' ' + topic + ' ' + action[1] + '?';
      }
    } else if (verb === 'is' || verb === 'are') {
      if (/^(available|due|closed|open)\b/i.test(rest))
        q =
          (rest.startsWith('available') && lengthUnit.test(rest) ? 'How long ' : 'When ') +
          verb +
          ' ' +
          topic +
          ' ' +
          rest.split(' ')[0] +
          '?';
      else
        q =
          (/^(at|in|beside|near|on the)\b/i.test(rest)
            ? 'Where '
            : lengthUnit.test(rest)
              ? 'How long '
              : 'What ') +
          verb +
          ' ' +
          topic +
          '?';
    } else q = 'What ' + (verb.endsWith('s') ? 'does ' : 'do ') + topic + ' ' + action + '?';
    if (!/^(?:the )?(?:it|they|this|that|he|she|we|you)$/i.test(topic) && q.length <= 80)
      options.set(chunk.page, q);
    if (options.size === 3) break;
  }
  return [...new Set(options.values())];
}
