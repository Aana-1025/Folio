import { normalize } from './pdf.js';
import { contextualize, extractEvidence, retrieve } from './search.js';

const refusal = 'I couldn’t find enough evidence in this PDF to answer that question.';

export async function attachEmbeddings(chunks, embedder) {
  if (!embedder) return { chunks, embeddingProfile: null };
  const indexed = [];
  const deadline = AbortSignal.timeout(25_000);
  try {
    for (let i = 0; i < chunks.length; i += 32) {
      const batch = chunks.slice(i, i + 32);
      const vectors = await embedder.embed(batch.map(({ text }) => text), deadline);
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
    if (!text || text.length > 650 || quote.length < 15 || quote.length > 500 || !source.text.includes(quote)) return null;
    claims.push({ text, citation: { page: source.page, quote } });
  }
  return claims;
}

export async function answerQuestion({ question, document, history, generator, embedder }) {
  const previous = contextualize(question, history);
  let fallbackReason;
  let retrieval = 'keyword';
  async function search(query, context = '', deadline) {
    let vector;
    if (embedder && document.embeddingProfile === embedder.profile) {
      try {
        [vector] = await embedder.embed([context ? `${query}\nPrevious question: ${context}` : query], deadline);
        retrieval = 'hybrid';
      } catch {
        fallbackReason = 'Semantic search was unavailable. Keyword search was used.';
      }
    }
    return retrieve(document.chunks, query, { previous: context, vector });
  }
  const sources = await search(question, previous);
  const base = () => ({ question, retrieval, usedContext: Boolean(previous) });
  if (generator && (sources.length || generator.canSearch)) {
    try {
      const context = sources.map(({ id, page, text }) => ({ id, page, text }));
      const available = new Map(context.map((chunk) => [chunk.id, chunk]));
      const response = await generator.generate({
        question,
        previous,
        sources: context,
        search: async (query, deadline) => {
          const matches = (await search(query, '', deadline)).map(({ id, page, text }) => ({ id, page, text }));
          for (const match of matches) available.set(match.id, match);
          return matches;
        },
      });
      const claims = validateClaims(response, [...available.values()]);
      if (claims?.length) return { ...base(), status: 'answered', mode: 'model', claims };
      if (claims) return { ...base(), status: 'insufficient', mode: 'model', claims: [], message: refusal };
      fallbackReason = 'The model citation could not be verified. Source excerpts were used.';
    } catch {
      fallbackReason = 'The answer model was unavailable. Source excerpts were used.';
    }
  }
  const evidence = extractEvidence(sources, question, previous);
  const meta = { ...base(), mode: 'extractive', ...(fallbackReason && { notice: fallbackReason }) };
  if (!evidence) return { ...meta, status: 'insufficient', claims: [], message: refusal };
  return {
    ...meta,
    status: 'answered',
    claims: [{ text: evidence.quote, citation: { page: evidence.chunk.page, quote: evidence.quote } }],
  };
}
