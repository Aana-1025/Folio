// Sync one notebook per PDF fingerprint. Each replica writes its own file so a
// delayed upload can never replace a newer file belonging to another device.
export async function fingerprint(file) {
  const digest = await crypto.subtle.digest('SHA-256', await file.arrayBuffer());
  return [...new Uint8Array(digest)].map((n) => n.toString(16).padStart(2, '0')).join('');
}
const uuid = /^[a-f0-9-]{36}$/;
const obj = (x) => x && typeof x === 'object' && !Array.isArray(x);
export function checkReplica(x, doc) {
  if (
    !obj(x) ||
    x.v !== 1 ||
    x.doc !== doc ||
    !obj(x.cards) ||
    !obj(x.clock) ||
    typeof x.note !== 'string' ||
    x.note.length > 1500000 ||
    Object.entries(x.clock).some(([k, n]) => !uuid.test(k) || !Number.isSafeInteger(n) || n < 0) ||
    Object.entries(x.cards).some(
      ([k, a]) =>
        !/^\d+-/.test(k) ||
        k.length > 400 ||
        !Array.isArray(a) ||
        typeof a[0] !== 'boolean' ||
        !Number.isSafeInteger(a[1]) ||
        !uuid.test(a[2]),
    )
  )
    throw Error('Invalid notebook');
  return x;
}
export function view(replica) {
  return {
    note: replica.note,
    status: Object.fromEntries(Object.entries(replica.cards).map(([k, a]) => [k, a[0]])),
  };
}
export function change(replica, writer, note, status) {
  const clock = { ...replica.clock },
    cards = { ...replica.cards };
  if (note !== replica.note) clock[writer] = (clock[writer] || 0) + 1;
  for (const [k, value] of Object.entries(status))
    if (value !== cards[k]?.[0])
      cards[k] = [value, Math.max(Date.now(), (cards[k]?.[1] || 0) + 1), writer];
  return { ...replica, note, clock, cards };
}
export function merge(replicas) {
  const clock = {},
    cards = {};
  for (const replica of replicas) {
    for (const [key, n] of Object.entries(replica.clock)) clock[key] = Math.max(clock[key] || 0, n);
    for (const [k, a] of Object.entries(replica.cards)) {
      const b = cards[k];
      if (!b || b[1] < a[1] || (b[1] === a[1] && b[2] < a[2])) cards[k] = a;
    }
  }
  // Keep independently edited notes side by side until a reader resolves them.
  function newer(a, b) {
    return (
      Object.keys(b.clock).every((k) => (a.clock[k] || 0) >= b.clock[k]) &&
      Object.keys(a.clock).some((k) => a.clock[k] > (b.clock[k] || 0))
    );
  }
  const tips = replicas.filter((a) => !replicas.some((b) => newer(b, a)));
  const variants = [...new Set(tips.map((r) => r.note).filter(Boolean))].sort();
  return {
    v: 1,
    doc: replicas[0].doc,
    clock,
    cards,
    note: variants.join('\n\n— Also edited on another device —\n\n'),
  };
}
const dbName = 'folio-sync-handles';
async function directory(key, value) {
  const db = await new Promise((resolve, reject) => {
    const req = indexedDB.open(dbName, 1);
    req.onupgradeneeded = () => req.result.createObjectStore('folders');
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction('folders', value === undefined ? 'readonly' : 'readwrite');
      const folders = tx.objectStore('folders');
      const r =
        value === undefined ? folders.get(key) : value ? folders.put(value, key) : folders.delete(key);
      tx.oncomplete = () => resolve(r.result);
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}
export const forgetFolder = (id) => directory(id, null);
export async function pickFolder(id) {
  const dir = await window.showDirectoryPicker({ mode: 'readwrite', id: 'folio-notes' });
  await directory(id, dir);
}
export async function folderStore(id, doc) {
  const root = await directory(id);
  if (!root || (await root.queryPermission({ mode: 'readwrite' })) !== 'granted') throw Error('folder');
  const dir = await (
    await root.getDirectoryHandle('Folio notebooks', { create: true })
  ).getDirectoryHandle(doc, { create: true });
  return {
    async read() {
      const files = {};
      for await (const [key, entry] of dir.entries()) {
        if (!/^[a-f0-9-]{36}\.json$/.test(key) || entry.kind !== 'file') continue;
        const file = await entry.getFile();
        if (file.size > 4000000) throw Error('File too large');
        if (file.size > 0) files[key] = JSON.parse(await file.text());
      }
      return files;
    },
    async write(key, body) {
      const dest = await (await dir.getFileHandle(key, { create: true })).createWritable();
      try {
        await dest.write(body);
        await dest.close();
      } catch (e) {
        await dest.abort().catch(() => {});
        throw e;
      }
    },
  };
}
let client;
export async function remote() {
  if (!client)
    client = import('remotestoragejs').then(
      ({ default: RemoteStorage }) =>
        new Promise((resolve, reject) => {
          const rs = new RemoteStorage({ cache: false, discovery: { allowPrivateAddresses: false } });
          rs.access.claim('folio', 'rw');
          rs.on('ready', () => resolve(rs));
          rs.on('error', () => reject(Error('Cloud connection failed')));
        }),
    );
  return client;
}
export async function accountStore(address, doc) {
  const rs = await remote();
  if (!rs.connected || rs.remote.userAddress !== address) throw Error('account');
  const files = rs.scope('/folio/' + doc + '/');
  return {
    read: () => files.getAll('', 0),
    write: (key, body) => files.storeFile('application/json', key, body),
  };
}
