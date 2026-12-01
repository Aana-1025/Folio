import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

export function createStore(path) {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path, { enableForeignKeyConstraints: true });
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA busy_timeout = 3000;
    CREATE TABLE IF NOT EXISTS workspaces (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      page_count INTEGER NOT NULL,
      pdf BLOB NOT NULL,
      chunks TEXT NOT NULL,
      embedding_profile TEXT
    );
    CREATE TABLE IF NOT EXISTS turns (
      sequence INTEGER PRIMARY KEY,
      workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
      response TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS turns_workspace ON turns(workspace_id, sequence);
  `);

  const insert = db.prepare('INSERT INTO workspaces VALUES (?, ?, ?, ?, ?, ?)');
  const document = db.prepare('SELECT id, name, page_count AS pageCount, chunks, embedding_profile AS embeddingProfile FROM workspaces WHERE id = ?');
  const metadata = db.prepare('SELECT id, name, page_count AS pageCount FROM workspaces WHERE id = ?');
  const file = db.prepare('SELECT pdf FROM workspaces WHERE id = ?');
  const remove = db.prepare('DELETE FROM workspaces WHERE id = ?');
  const turns = db.prepare('SELECT response FROM turns WHERE workspace_id = ? ORDER BY sequence DESC LIMIT ?');
  const save = db.prepare('INSERT INTO turns(workspace_id, response) VALUES (?, ?)');
  return {
    insert({ id, name, pageCount, pdf, chunks, embeddingProfile }) {
      insert.run(id, name, pageCount, pdf, JSON.stringify(chunks), embeddingProfile);
    },
    document(id) {
      const row = document.get(id);
      return row && { ...row, chunks: JSON.parse(row.chunks) };
    },
    metadata: (id) => metadata.get(id),
    file: (id) => file.get(id)?.pdf,
    remove: (id) => remove.run(id).changes > 0,
    turns: (id, limit = 100) => turns.all(id, limit).reverse().map(({ response }) => JSON.parse(response)),
    save: (id, response) => save.run(id, JSON.stringify(response)),
    close: () => db.close(),
  };
}
