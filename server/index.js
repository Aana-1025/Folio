import { fileURLToPath } from 'node:url';
import { createApp } from './src/app.js';
import { createEmbedder, createGenerator } from './src/provider.js';
import { createStore } from './src/store.js';

const env = process.env;
const store = createStore(
  env.DATABASE_PATH || fileURLToPath(new URL('./data/folio.sqlite', import.meta.url)),
);
const app = createApp({
  store,
  users: JSON.parse(env.FOLIO_USERS || '{}'),
  embedder: createEmbedder(env),
  generator: createGenerator(env),
  dist: fileURLToPath(new URL('../client/dist', import.meta.url)),
});
const port = Number(env.PORT || 5000);
const host = env.HOST || '127.0.0.1';
app.listen(port, host, () => console.log(`Folio is listening at http://${host}:${port}`));
