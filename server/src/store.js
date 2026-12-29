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
    CREATE TABLE IF NOT EXISTS passages (
      workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
      ordinal INTEGER NOT NULL,
      page INTEGER NOT NULL,
      body TEXT NOT NULL,
      PRIMARY KEY(workspace_id,ordinal)
    );
    CREATE INDEX IF NOT EXISTS passages_page ON passages(workspace_id,page);
    CREATE TABLE IF NOT EXISTS turns (
      sequence INTEGER PRIMARY KEY,
      workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
      response TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS turns_workspace ON turns(workspace_id, sequence);
  `);

  if (
    !db
      .prepare('PRAGMA table_info(workspaces)')
      .all()
      .some((c) => c.name === 'owner')
  )
    db.exec("ALTER TABLE workspaces ADD COLUMN owner TEXT NOT NULL DEFAULT ''");
  const addPassage = db.prepare('INSERT INTO passages VALUES(?,?,?,?)');
  const passages = db.prepare('SELECT body FROM passages WHERE workspace_id=? ORDER BY ordinal');
  const access = db.prepare('SELECT owner FROM workspaces WHERE id=?');
  const cache = new Map();
  const insert = db.prepare('INSERT INTO workspaces VALUES (?, ?, ?, ?, ?, ?, ?)');
  const document = db.prepare(
    'SELECT id, name, page_count AS pageCount, chunks, embedding_profile AS embeddingProfile FROM workspaces WHERE id = ?',
  );
  const metadata = db.prepare('SELECT id, name, page_count AS pageCount FROM workspaces WHERE id = ?');
  const file = db.prepare('SELECT pdf FROM workspaces WHERE id = ?');
  const remove = db.prepare('DELETE FROM workspaces WHERE id = ?');
  const turns = db.prepare(
    'SELECT response FROM turns WHERE workspace_id = ? ORDER BY sequence DESC LIMIT ?',
  );
  const save = db.prepare('INSERT INTO turns(workspace_id, response) VALUES (?, ?)');
  return {
    owner: (id) => access.get(id)?.owner,
    insert({ owner = '', id, name, pageCount, pdf, chunks, embeddingProfile }) {
      db.exec('BEGIN IMMEDIATE');
      try {
        insert.run(id, name, pageCount, pdf, '[]', embeddingProfile, owner);
        chunks.forEach((c, i) => addPassage.run(id, i, c.page, JSON.stringify(c)));
        db.exec('COMMIT');
      } catch (e) {
        db.exec('ROLLBACK');
        throw e;
      }
    },
    document(id) {
      if (cache.has(id)) return cache.get(id);
      const row = document.get(id);
      if (row) {
        // Older local databases keep the full index on the workspace row.
        row.chunks =
          row.chunks === '[]' ? passages.all(id).map((r) => JSON.parse(r.body)) : JSON.parse(row.chunks);
        if (cache.size >= 3) cache.delete(cache.keys().next().value);
        cache.set(id, row);
      }
      return row;
    },
    metadata: (id) => metadata.get(id),
    file: (id) => file.get(id)?.pdf,
    remove(id) {
      cache.delete(id);
      return remove.run(id).changes > 0;
    },
    turns: (id, limit = 100) =>
      turns
        .all(id, limit)
        .reverse()
        .map(({ response }) => JSON.parse(response)),
    save: (id, response) => save.run(id, JSON.stringify(response)),
    close: () => db.close(),
  };
}
