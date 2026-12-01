export async function request(path, options) {
  const response = await fetch(`/api${path}`, options).catch(() => {
    throw new Error('Folio could not reach the server. Check that the server is running.');
  });
  if (response.status === 204) return;
  const body = await response.json().catch(() => null);
  if (!response.ok) throw Object.assign(new Error(body?.error || 'The request failed. Try again.'), { status: response.status });
  if (!body) throw new Error('The server returned an unreadable response.');
  return body;
}

export const workspacePath = (id) => `/workspaces/${encodeURIComponent(id)}`;
