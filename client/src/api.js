export async function request(path, options, progress) {
  if (import.meta.env.MODE === 'pages') {
    if (path === '/health')
      return { status: 'ok', generation: 'extractive', semanticSearch: false, reader: 'browser' };
    const { localRequest } = await import('./pages.js');
    return localRequest(path, options, progress);
  }
  const response = await fetch(`/api${path}`, options).catch(() => {
    throw new Error('Folio could not reach the server. Check that the server is running.');
  });
  if (response.status === 204) return;
  if (response.ok && response.headers.get('content-type')?.includes('application/x-ndjson')) {
    const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
    let buffer = '';
    const claims = [];
    while (true) {
      const { done, value } = await reader.read();
      if (done) throw new Error('The answer was interrupted. Reopen the PDF to check its history.');
      const lines = (buffer + value).split('\n');
      buffer = lines.pop();
      for (const line of lines) {
        const event = JSON.parse(line);
        if (event.message) progress?.(event.message);
        if (event.claim) claims.push(event.claim);
        if (event.turn) return { ...event.turn, claims };
      }
    }
  }
  const body = await response.json().catch(() => null);
  if (!response.ok)
    throw Object.assign(new Error(body?.error || 'The request failed. Try again.'), {
      status: response.status,
    });
  if (!body) throw new Error('The server returned an unreadable response.');
  return body;
}

export const workspacePath = (id) => `/workspaces/${encodeURIComponent(id)}`;
