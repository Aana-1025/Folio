import { simplify } from './deck';
import { supported, walkthrough } from './coach';

let worker, expiry;
function release() {
  clearTimeout(expiry);
  worker?.terminate();
  worker = null;
}
export function portable(source, style, signal, progress) {
  const root = new URL(
    import.meta.env.DEV ? '/dist/ai/' : import.meta.env.BASE_URL + 'ai/',
    location.origin,
  ).href;
  return new Promise((resolve, reject) => {
    signal.throwIfAborted();
    clearTimeout(expiry);
    const agent = (worker ??= new Worker(new URL('./tutor.worker.js', import.meta.url), {
      type: 'module',
    }));
    const timeout = setTimeout(fail, 180000);
    function done() {
      clearTimeout(timeout);
      signal.removeEventListener('abort', fail);
      agent.onmessage = null;
      agent.onerror = null;
    }
    function fail() {
      done();
      release();
      reject(Error('Model unavailable'));
    }
    agent.onerror = fail;
    agent.onmessage = ({ data }) => {
      if (data.progress) return progress(data.progress);
      if (data.error) return fail();
      done();
      expiry = setTimeout(release, 90000);
      resolve(data.draft);
    };
    signal.addEventListener('abort', fail, { once: true });
    agent.postMessage({ root, source, style });
  });
}

// Short models sometimes leave out an important qualifier or simply echo
// their input. In those cases, build the guide from the original clauses.
export function faithful(draft, source) {
  if (
    !supported(draft, source) ||
    draft.length < source.length * 0.55 ||
    draft.length > source.length * 1.45 ||
    !/[.!?]$/.test(draft)
  )
    return false;
  const important =
    /\b(?:refundable|non-refundable|only|until|unless|except|during|if|never|may|must|shall|before|after|within|at least|at most|less than|more than|business days?|free)\b|[$£€₹]?\d+(?:[.,:]\d+)*(?:%|\s?(?:hours?|days?|months?|years?|minutes?|weeks?))?/gi;
  const facts = (v) => (v.toLowerCase().match(important) || []).join('|');
  if (facts(draft) !== facts(source)) return false;
  const words = (text) => text.toLowerCase().match(/[\p{L}\d]+/gu) || [];
  const known = new Set([
    ...words(source),
    ...words(simplify(source)),
    ...words(
      'the this they there and that your with into from about which what does means when time have has will would then gets takes',
    ),
  ]);
  const terms = words(draft).filter((w) => w.length > 2);
  return !terms.some((w) => !known.has(w)) && !/\b(\w+)(?:\s+\1){2,}/i.test(draft);
}
const clean = (t) => t.trim().replace(/[.?!]$/, '');
export function explainParts(source, style) {
  const parts = walkthrough(source);
  const brief = simplify(source)
    .replace(/\bis composed of a stack of\b/gi, 'is built from')
    .replace(/\bis composed of\b/gi, 'is made of')
    .replace(/\bconsists of\b/gi, 'contains');
  if (style === 'simple') {
    if (parts[1]?.label === 'Time limit' && parts[2]?.label === 'Count from here')
      return (
        'Start counting when ' +
        clean(parts[2].line) +
        '. ' +
        parts[0].line +
        ' ' +
        parts[1].line.toLowerCase() +
        '.'
      );
    if (
      parts[1]?.label === 'Amount' &&
      /^a (?:refundable |non-refundable )?(?:deposit|fee)$/i.test(parts[0].line) &&
      /^is collected at (?:the )?(?:pickup|check-in|checkout|registration)$/i.test(parts[2].line)
    )
      return (
        'At ' +
        parts[2].line.replace(/^is collected at (?:the )?/i, '') +
        ', you pay ' +
        parts[0].line.replace(/^A /, 'a ') +
        ' of ' +
        parts[1].line +
        '.'
      );
    if (brief !== source) return brief;
  }
  if (parts.length > 1)
    return parts.map(({ label, line }, i) => i + 1 + '. ' + label + ' — ' + line).join('\n');
  if (parts[0]?.label === 'Figures to look for')
    return (
      'Focus on ' +
      parts[0].line +
      '. Check what this number measures and which situation it applies to.'
    );
  if (parts[0]?.label === 'Reading question') return parts[0].line;
  return brief;
}
