import { useState } from 'react';
import { FolderSync } from 'lucide-react';
// The file stays under the reader's control. No account or document text is sent to a service.
export default function NotebookSync({ source, note, status, restore }) {
  const [info, setInfo] = useState('');
  const name = source.name.replace(/\.pdf$/i, '') + '.folio.json';
  const data = () =>
    JSON.stringify({ version: 1, name: source.name, pages: source.pageCount, note, status }, null, 2);
  async function write() {
    try {
      if (window.showSaveFilePicker) {
        const h = await window.showSaveFilePicker({
          suggestedName: name,
          types: [{ description: 'Folio notebook', accept: { 'application/json': ['.json'] } }],
        });
        const target = await h.createWritable();
        await target.write(data());
        await target.close();
      } else {
        const a = document.createElement('a');
        a.href = URL.createObjectURL(new Blob([data()], { type: 'application/json' }));
        a.download = name;
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 3000);
      }
      setInfo('Notebook exported.');
    } catch (e) {
      if (e.name !== 'AbortError') setInfo('Could not write this file.');
    }
  }
  async function load(file) {
    if (!file) return;
    try {
      if (file.size > 3000000) throw Error();
      const d = JSON.parse(await file.text());
      if (
        d.name !== source.name ||
        d.pages !== source.pageCount ||
        d.version !== 1 ||
        typeof d.note !== 'string' ||
        !d.status ||
        typeof d.status !== 'object' ||
        !Object.values(d.status).every((v) => typeof v === 'boolean')
      )
        throw Error();
      restore(d.note && !note.includes(d.note) ? [note, d.note].filter(Boolean).join('\n\n') : note, {
        ...d.status,
        ...status,
      });
      setInfo('Merged notes and progress. Local ratings take priority.');
    } catch {
      setInfo('Choose a Folio backup for this PDF.');
    }
  }
  return (
    <details className="sync">
      <summary>
        <FolderSync /> Take notes to another device
      </summary>
      <p>
        Save a file to your own synced folder, then import it with the same PDF open on the other device.
        Includes notes and study prompts, without the original PDF. Sync is manual.
      </p>
      <button onClick={write}>Save backup</button>
      <label>
        Merge backup
        <input
          type="file"
          accept=".json"
          onChange={(e) => {
            load(e.target.files[0]);
            e.target.value = '';
          }}
        />
      </label>
      <small>{info}</small>
    </details>
  );
}
