import { simplify } from './deck';
import { supported, walkthrough } from './coach';

let worker, expiry;
function release() {
  clearTimeout(expiry);
  worker?.terminate();
  worker = null;
}
export function portable(source, style, signal, progress, question) {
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
    agent.postMessage({ root, source, style, question });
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
// The second pass may point at one unique span. Reject fragments of a
// quantity (e.g. "5" inside "$25") and any wording absent from the page.
export function findDetail(text, result) {
  const span = result.trim().replace(/^["“]|["”]$/g, '');
  if (!span || span.length > 130 || span.length > text.length * 0.85 || !/[\p{L}\d]/u.test(span))
    return null;
  const i = text.indexOf(span);
  if (i < 0 || i !== text.lastIndexOf(span)) return null;
  const left = text.slice(0, i),
    right = text.slice(i + span.length);
  if (/[\p{L}\d$£€₹]$|\d[.,:]$/u.test(left) || /^[\p{L}\d%]|^[.,:]\d/u.test(right)) return null;
  return { left, span, right };
}
export function joinWords(text) {
  return text.replace(/(\p{Ll})-\s+(\p{Ll})/gu, '$1$2');
}
export function explainParts(source, style) {
  source = joinWords(source);
  const parts = walkthrough(source);
  const brief = simplify(source)
    .replace(/\bis composed of a stack of\b/gi, 'is built by stacking')
    .replace(/\bis composed of\b/gi, 'is made of')
    .replace(/\bconsists of\b/gi, 'contains');
  const command = brief.match(
    /^((?:git|npm|pip|docker|kubectl) [\w-]+) (show|list|print|display|install|remove|create|download|check) (.+)$/i,
  );
  const setting = brief.match(
    /^(?:we|they) (?:use|used) ([^,.]{2,60}) with (?:a |an )?([\w -]{2,50}) of (\d+(?:\.\d+)?%?)\.?$/i,
  );
  const percent = brief.match(/(?:^|\s)(\d{1,2}(?:\.\d+)?%) of /i);
  const present = brief.match(
    /^((?:Launched|Built|Founded|Established|Opened|Published|Released|Created) (?:on|in) .+?), ([A-Z][\w-]*) is (.+)$/,
  );
  if (command)
    return style === 'steps'
      ? '1. Command — ' + command[1] + '\n2. What it does — ' + command[2] + ' ' + command[3]
      : 'Use ' + command[1] + ' to ' + command[2] + ' ' + clean(command[3]) + '.';
  if (setting)
    return style === 'steps'
      ? '1. Method — ' + setting[1] + '\n2. Setting — ' + setting[2] + '\n3. Value — ' + setting[3]
      : 'The method is ' + setting[1] + '. The ' + setting[2] + ' is ' + setting[3] + '.';
  if (percent && !/[-−]\s*\d/.test(brief)) {
    const ratio = percent[1] + ' means ' + percent[1].slice(0, -1) + ' out of every 100.';
    return style === 'steps'
      ? '1. Read the percentage — ' + ratio + '\n2. Apply it here — ' + brief
      : ratio + ' ' + brief;
  }
  if (present) {
    const event = present[2] + ' was ' + present[1][0].toLowerCase() + present[1].slice(1) + '.';
    const description =
      'The document describes ' + present[2] + ' as ' + present[3].replace(/^currently /, '');
    return style === 'steps' ? '1. ' + event + '\n2. ' + description : event + ' ' + description;
  }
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
  if (parts[0]?.label === 'Figures to look for') return brief + '\nKey figures — ' + parts[0].line;
  if (parts[0]?.label === 'Reading question') return brief + '\n' + parts[0].line;
  return brief;
}
