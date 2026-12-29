import { normalize } from './text.js';
import { contextualize, answerFromPassages, retrieve, summarize } from './search.js';

const refusal = 'I couldn’t find enough evidence in this PDF to answer that question.';

export async function attachEmbeddings(chunks, embedder) {
  if (!embedder) return { chunks, embeddingProfile: null };
  const indexed = [];
  const deadline = AbortSignal.timeout(25_000);
  try {
    for (let i = 0; i < chunks.length; i += 32) {
      const batch = chunks.slice(i, i + 32);
      const vectors = await embedder.embed(
        batch.map(({ text }) => text),
        deadline,
      );
      indexed.push(...batch.map((chunk, index) => ({ ...chunk, embedding: vectors[index] })));
    }
    return { chunks: indexed, embeddingProfile: embedder.profile };
  } catch {
    return { chunks, embeddingProfile: null };
  }
}

function validateClaims(response, sources) {
  if (!Array.isArray(response?.claims) || response.claims.length > 4) return null;
  const claims = [];
  for (const claim of response.claims) {
    const source = sources.find(({ id }) => id === claim?.sourceId);
    if (!source || typeof claim.text !== 'string' || typeof claim.quote !== 'string') return null;
    const text = normalize(claim.text);
    const quote = normalize(claim.quote);
    if (
      !text ||
      text.length > 650 ||
      quote.length < 15 ||
      quote.length > 500 ||
      !source.text.includes(quote)
    )
      return null;
    // A literal quotation alone does not establish the truth of a generated number.
    const quantities = (value) =>
      value
        .toLowerCase()
        .match(
          /[$£€₹]?\d+(?:[.,:]\d+)*(?:%|\s?(?:a\.m\.|p\.m\.|hours?|days?|weeks?|months?|years?|minutes?)\b)?|\b(?:one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)\b/gu,
        ) || [];
    const cited = quantities(quote);
    if (quantities(text).some((n) => !cited.includes(n))) return null;
    claims.push({ text, citation: { page: source.page, quote } });
  }
  return claims;
}

export async function answerQuestion({
  question,
  document,
  history,
  generator,
  embedder,
  similarities,
  progress = () => {},
}) {
  const previous = contextualize(question, history);
  let fallbackReason;
  let retrieval = 'keyword';
  async function search(query, context = '', deadline) {
    let vector;
    if (embedder && document.embeddingProfile === embedder.profile) {
      try {
        [vector] = await embedder.embed(
          [context ? `${query}\nPrevious question: ${context}` : query],
          deadline,
        );
        retrieval = 'hybrid';
      } catch {
        fallbackReason = 'Semantic search was unavailable. Keyword search was used.';
      }
    }
    return retrieve(document.chunks, query, { previous: context, vector });
  }
  if (/^(summarize|summarise|overview)( this( pdf| document)?)?[.!?]?$/i.test(question)) {
    const claims = summarize(document.chunks);
    return {
      question,
      claims,
      mode: 'extractive',
      status: claims.length ? 'answered' : 'insufficient',
      message: claims.length ? 'Key points from across the document' : refusal,
    };
  }
  progress('Looking through the pages…');
  const sources = await search(question, previous);
  const base = () => ({ question, retrieval, usedContext: Boolean(previous) });
  if (generator && (sources.length || generator.canSearch)) {
    try {
      const context = sources.map(({ id, page, text }) => ({ id, page, text }));
      const available = new Map(context.map((chunk) => [chunk.id, chunk]));
      progress('Reading the retrieved passages…');
      const response = await generator.generate({
        question,
        previous,
        sources: context,
        search: async (query, deadline) => {
          progress('Checking another passage…');
          const matches = (await search(query, '', deadline)).map(({ id, page, text }) => ({
            id,
            page,
            text,
          }));
          for (const match of matches) available.set(match.id, match);
          return matches;
        },
      });
      const claims = validateClaims(response, [...available.values()]);
      if (claims?.length) return { ...base(), status: 'answered', mode: 'model', claims };
      if (claims)
        return { ...base(), status: 'insufficient', mode: 'model', claims: [], message: refusal };
      fallbackReason = 'The model citation could not be verified. Source excerpts were used.';
    } catch {
      fallbackReason = 'The answer model was unavailable. Source excerpts were used.';
    }
  }
  const expanded = question
    .replace(/^explain\s+(?:to me\s+)?/i, '')
    .replace(/\s+in (?:simple|plain) (?:words|english|terms)[?.!]*$/i, '')
    .replace(/\bpuncture\b/gi, 'flat tire');

  const meta = { ...base(), mode: 'extractive', ...(fallbackReason && { notice: fallbackReason }) };
  const parts = expanded.split(/\s+and\s+(?=when\b|how\b|what\b|where\b|who\b|why\b)/i).slice(0, 4);
  const claims = [];
  let message;
  for (const [i, part] of parts.entries()) {
    const answer = answerFromPassages(document.chunks, part, i ? parts[0] : previous, similarities);
    if (!answer || answer.related)
      return { ...meta, status: 'insufficient', claims: [], related: answer?.related, message: refusal };
    if (answer.message) message = answer.message;
    for (const claim of answer.claims)
      if (!claims.some((c) => c.text === claim.text)) claims.push(claim);
  }
  return { ...meta, status: 'answered', claims, ...(message && { message }) };
}
