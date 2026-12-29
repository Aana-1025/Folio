export const maxBytes = 10 * 1024 * 1024;
export const maxPages = 100;
export const maxCharacters = 400_000;

export function normalize(text) {
  return text.replace(/\s+/gu, ' ').trim();
}

export function chunkPages(pages, size = 920, overlap = 140) {
  const chunks = [];
  for (const { page, text } of pages) {
    const blocks = [];
    for (const line of text.split(/\n/).map(normalize).filter(Boolean)) {
      const last = blocks.at(-1);
      // Command-reference PDFs put each command on its own line above its description.
      const isCommand =
        /^(?:git|npm|pip|docker|kubectl|yarn|cargo|python|curl|node|go) [a-z-]+(?: |$)/.test(line);
      if (!isCommand && last && !/[.!?:]$/.test(last) && (/^\p{Ll}/u.test(line) || last.length >= 45))
        blocks[blocks.length - 1] += ' ' + line;
      else blocks.push(line);
    }
    const clean = blocks.join(' ');
    let start = 0;
    while (start < clean.length) {
      let end = Math.min(start + size, clean.length);
      if (end < clean.length) {
        const boundary = clean.lastIndexOf(' ', end);
        if (boundary > start + size * 0.7) end = boundary;
        if (/[\uD800-\uDBFF]/u.test(clean[end - 1])) end--;
      }
      let offset = 0;
      const pieces = blocks
        .map((block) => {
          const pos = offset;
          offset += block.length + 1;
          return block.slice(Math.max(0, start - pos), Math.max(0, end - pos)).trim();
        })
        .filter(Boolean);
      chunks.push({
        blocks: pieces,
        id: `p${page}-${chunks.length + 1}`,
        page,
        text: clean.slice(start, end).trim(),
      });
      if (end === clean.length) break;
      const overlapStart = end - overlap;
      const nextWord = clean.indexOf(' ', overlapStart);
      start = nextWord >= overlapStart && nextWord < end ? nextWord + 1 : overlapStart;
      if (/[\uDC00-\uDFFF]/u.test(clean[start])) start--;
    }
  }
  return chunks;
}
