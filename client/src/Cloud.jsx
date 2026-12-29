import { useEffect, useRef, useState } from 'react';
import { Cloud, FolderSync, RefreshCw } from 'lucide-react';
import { workspacePath } from './api';
import {
  fingerprint,
  change,
  checkReplica,
  view,
  merge,
  accountStore,
  folderStore,
  pickFolder,
  forgetFolder,
  remote,
} from './sync';
function read(key) {
  try {
    return JSON.parse(localStorage.getItem(key));
  } catch {
    return null;
  }
}
export default function CloudSync({ source, note, status, restore, visible }) {
  const id = source.id,
    key = 'sync:' + id;
  const [config, setConfig] = useState(() => read(key));
  const [address, setAddress] = useState(() => config?.address || '');
  const [message, setMessage] = useState(''),
    [online, setOnline] = useState(navigator.onLine);
  const [busy, setBusy] = useState(false);
  const trigger = useRef(null);
  const current = useRef();
  useEffect(() => {
    current.current = { note, status, restore };
  }, [note, status, restore]);
  function stop() {
    localStorage.removeItem(key);
    if (config?.address)
      remote()
        .then((rs) => rs.disconnect())
        .catch(() => {});
    if (config?.folder) forgetFolder(id).catch(() => {});
    setConfig(null);
    setMessage('Stopped on this device. Your stored copies are unchanged.');
  }
  async function connect(folder) {
    setBusy(true);
    try {
      if (folder) await pickFolder(id);
      const file =
        source.file ||
        (await fetch('/api' + workspacePath(id) + '/pdf').then((r) => {
          if (!r.ok) throw Error();
          return r.blob();
        }));
      const doc = await fingerprint(file);
      const next = {
        doc,
        writer: config?.writer || crypto.randomUUID(),
        folder,
        address: folder ? '' : address.trim(),
      };
      if (!folder) {
        if (!/^[^@\s/]+@[a-z0-9.-]+\.[a-z]+$/i.test(next.address)) throw Error('address');
        const rs = await remote();
        if (rs.connected && rs.remote.userAddress !== next.address) throw Error('mismatch');
        if (!rs.connected) {
          rs.on('error', () =>
            setMessage('Could not reach your storage provider. Check the address and try again.'),
          );
          localStorage.setItem(key, JSON.stringify({ ...read(key), ...next }));
          sessionStorage.setItem('folio-connect', id);
          setMessage('Waiting for provider authorization…');
          rs.connect(next.address);
          return;
        }
      }
      localStorage.setItem(key, JSON.stringify({ ...read(key), ...next }));
      setConfig(next);
    } catch (e) {
      if (e.name !== 'AbortError')
        setMessage(
          e.message === 'mismatch'
            ? 'Disconnect the other account before switching.'
            : e.message === 'address'
              ? 'Enter your remoteStorage address.'
              : 'Could not connect. Check access and try again.',
        );
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    if (!config) return;
    let active = true,
      timer,
      running = false,
      again = false;
    const { writer, doc } = config,
      filename = writer + '.json';
    async function sync() {
      if (!active) return;
      if (running) {
        again = true;
        return;
      }
      running = true;
      try {
        setOnline(navigator.onLine);
        if (!navigator.onLine && !config.folder) {
          setMessage('Offline · edits kept here until reconnect');
          return;
        }
        const store = config.folder
          ? await folderStore(id, doc)
          : await accountStore(config.address, doc);
        if (!active) return;
        const files = await store.read();
        if (!active) return;
        const peers = Object.entries(files)
          .filter(([k]) => /^[a-f0-9-]{36}\.json$/.test(k))
          .map(([, r]) => checkReplica(r, doc));
        const state = read(key);
        if (state?.writer !== writer) return;
        const { note, status, restore } = current.current;
        const mine = change(
          state.last || { v: 1, doc, note: '', clock: {}, cards: {} },
          writer,
          note,
          status,
        );
        const merged = merge([mine, ...peers]);
        const updated = view(merged);
        const next = JSON.stringify(merged);
        if (next.length > 1800000) throw Error('large');
        localStorage.setItem(key, JSON.stringify({ ...config, last: merged }));
        if (updated.note !== note || JSON.stringify(updated.status) !== JSON.stringify(status))
          restore(updated.note, updated.status);
        if (JSON.stringify(files[filename]) !== next) await store.write(filename, next);
        if (active)
          setMessage(
            (config.folder ? 'Folder updated' : 'Cloud updated') +
              ' · ' +
              new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          );
      } catch (e) {
        if (active)
          setMessage(
            e.message === 'folder'
              ? 'Select your folder again to restore access.'
              : e.message === 'account'
                ? 'Reconnect your remoteStorage account.'
                : e.message === 'large'
                  ? 'Notebook too large. Export a backup.'
                  : 'Sync paused · saved locally. Retrying automatically.',
          );
      } finally {
        running = false;
        if (again) {
          again = false;
          timer = setTimeout(sync, 300);
        }
      }
    }
    trigger.current = sync;
    timer = setTimeout(sync, 160);
    const interval = setInterval(sync, config.folder ? 5000 : 20000);
    window.addEventListener('online', sync);
    window.addEventListener('offline', sync);
    window.addEventListener('focus', sync);
    return () => {
      active = false;
      trigger.current = null;
      clearInterval(interval);
      clearTimeout(timer);
      window.removeEventListener('focus', sync);
      window.removeEventListener('online', sync);
      window.removeEventListener('offline', sync);
    };
  }, [config, id, key]);
  useEffect(() => {
    if (!config) return;
    const timer = setTimeout(() => trigger.current?.(), 950);
    return () => clearTimeout(timer);
  }, [config, note, status]);
  return (
    <section hidden={!visible} className="cloud">
      <details open={!!config || undefined}>
        <summary>
          <Cloud />
          Automatic cloud sync {config ? '· On' : ''}
        </summary>
        <p>
          Sync this PDF’s notes and study progress while it’s open. Open the same PDF and connect on each
          device. Only notes and study progress are shared.
        </p>
        {config ? (
          <>
            <p>
              {config.folder
                ? 'Folio saves to your folder. Check your drive app to confirm the cloud upload.'
                : config.address}
            </p>
            <div className="studyrow">
              <button onClick={() => trigger.current?.()}>
                <RefreshCw />
                Sync now
              </button>
              <button onClick={stop}>Disconnect</button>
            </div>
            {config.folder && message.includes('again') && (
              <button onClick={() => connect(true)}>Choose folder again</button>
            )}
            {config.address && message.includes('Reconnect') && (
              <button onClick={() => connect(false)}>Reconnect</button>
            )}
          </>
        ) : (
          <>
            <p>
              Files contain readable notes, quotes and study prompts. Choose private storage you trust.
            </p>
            {window.showDirectoryPicker && (
              <>
                <button className="pink" disabled={busy} onClick={() => connect(true)}>
                  <FolderSync />
                  Choose synced folder
                </button>
                <p>Pick a folder in OneDrive, Dropbox or Google Drive on this computer.</p>
              </>
            )}
            <label>
              remoteStorage account
              <input
                value={address}
                placeholder="you@provider.example"
                type="email"
                onChange={(e) => setAddress(e.target.value)}
              />
            </label>
            <button disabled={busy || !address} onClick={() => connect(false)}>
              Connect account
            </button>
          </>
        )}
        <small role="status">
          {!online && config?.folder ? 'Offline · folder only. ' : ''}
          {message}
        </small>
      </details>
    </section>
  );
}
