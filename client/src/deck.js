import { keyFacts, terms } from '../../server/src/search.js';

const value =
  /[$£€₹]\d+(?:[.,]\d+)?(?: per \w+)?|\b\d{1,2}:\d{2}\s*(?:[ap]\.?m\.?)?|\b(?:\d+(?:\.\d+)?|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)(?:[- ](?:business |operating )?(?:days?|minutes?|years?|months?|hours?|weeks?|books?|seconds?|degrees?|percent|miles?|km|kg|ml|cm)\b|%|\s[ap]m\b)|\b(?:Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday|midnight|noon|weekends?|weekdays?)\b/i;
const ignored =
  /^(?:according|following|section|chapter|available|document|before|after|there|where|these|through|within|during|cannot|should|everyone|every|other|between|figure|table|without|would|which|about|please|their|first|shall|including|include|includes|being|could|using|often|example|paper|research|found|shown|those|under|above|below|however|information)$/i;

export function cardsFor(chunks) {
  const ranked = keyFacts(chunks);
  const pages = new Map();
  for (const row of ranked) {
    const { quote, chunk } = row;
    if (quote.length > 260 || quote.length < 15 || !/[.!?]$/.test(quote)) continue;
    const answer =
      quote.match(value)?.[0]?.trim().replace(/\.$/, '') ||
      quote.match(
        /\b(?:under|over|at least|up to|no more than|aged?|before|after) (\d+(?:\.\d+)?)(?!\w)/i,
      )?.[1] ||
      quote.match(/^(.{3,36}?) (?:means|refers to|is defined as|is a |is an )/i)?.[1] ||
      quote
        .match(/[\p{L}][\p{L}-]{3,}/gu)
        ?.filter((w) => !ignored.test(w) && terms(w).length)
        .sort((a, b) => b.length - a.length)[0];
    if (!answer || quote.length - answer.length < 9) continue;
    const prompt = quote.replace(answer, '_____');
    if (prompt.toLowerCase().includes(answer.toLowerCase())) continue;
    const page = chunk.page;
    if (!pages.has(page)) pages.set(page, []);
    const list = pages.get(page);
    if (list.length < 24 && !list.some((c) => c.prompt === prompt))
      list.push({ page, quote, prompt, answer, id: page + '-' + prompt });
  }
  const cards = [];
  for (let n = 0; n < 24; n++) for (const list of pages.values()) if (list[n]) cards.push(list[n]);
  return cards;
}

export function choicesFor(card, deck) {
  const category = (s) =>
    /[$£₹€]/.test(s)
      ? 'price'
      : /\d:\d|\d\s?[ap]\.?m|noon|midnight/i.test(s)
        ? 'clock'
        : /minutes?|hours?|days?|weeks?|months?|years?/i.test(s)
          ? 'duration'
          : /\d/.test(s)
            ? 'number'
            : 'word';
  const options = [...new Set(deck.map((c) => c.answer))]
    .filter(
      (v) =>
        v.toLowerCase() !== card.answer.toLowerCase() &&
        category(v) === category(card.answer) &&
        !card.quote.toLowerCase().includes(v.toLowerCase()),
    )
    .slice(0, 3);
  if (options.length < 2) return [];
  const seed = Array.from(card.prompt).reduce((n, c) => n + c.charCodeAt(0), 0);
  options.splice(seed % (options.length + 1), 0, card.answer);
  return options;
}

export function simplify(text) {
  return text
    .replace(/\bprior to\b/gi, 'before')
    .replace(/\bin the event that\b/gi, 'if')
    .replace(/\bis required to\b/gi, 'must')
    .replace(/\bare required to\b/gi, 'must')
    .replace(/\bsubsequent to\b/gi, 'after')
    .replace(/\bapproximately\b/gi, 'about')
    .replace(/\butilize\b/gi, 'use')
    .replace(/\bpursuant to\b/gi, 'under')
    .replace(/\bcommence\b/gi, 'start')
    .replace(/\bterminates\b/gi, 'ends')
    .replace(/\bwithout delay\b/gi, 'immediately')
    .replace(/\bin order to\b/gi, 'to')
    .replace(/\bincur a charge of\b/gi, 'cost')
    .replace(/\bwithin a period of\b/gi, 'within')
    .replace(/\bmust be accompanied by\b/gi, 'must come with')
    .replace(/\bpermitted to\b/gi, 'allowed to')
    .replace(/\bno later than\b/gi, 'by')
    .replace(/\bprior notification\b/gi, 'advance notice');
}
export function sameAnswer(a, b) {
  const clean = (s) =>
    s
      .normalize('NFKC')
      .toLowerCase()
      .trim()
      .replace(/\b(one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)\b/g, (w) =>
        String(
          'zero one two three four five six seven eight nine ten eleven twelve'.split(' ').indexOf(w),
        ),
      )
      .replace(/(\d)(?::00)?\s*([ap])\.?m\.?$/, '$1 $2m')
      .replace(/[\s-]+/g, ' ');
  return clean(a) === clean(b);
}
