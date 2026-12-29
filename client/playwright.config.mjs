import { defineConfig } from '@playwright/test';
const pages = process.env.FOLIO_PAGES === '1';
const live = process.env.FOLIO_LIVE === '1';
const baseURL = live
  ? 'https://aana-1025.github.io/Folio/'
  : pages
    ? 'http://127.0.0.1:5289/Folio/'
    : 'http://127.0.0.1:5288/';
export default defineConfig({
  testDir: './e2e',
  workers: 1,
  use: {
    baseURL,
    channel: process.env.FOLIO_BROWSER || undefined,
    viewport: { width: 1584, height: 992 },
  },
  webServer: live
    ? undefined
    : pages
      ? {
          command:
            'npx vite preview --outDir dist-pages --base /Folio/ --host 127.0.0.1 --port 5289 --strictPort',
          url: baseURL,
        }
      : {
          command: 'node ../server/index.js',
          env: {
            DATABASE_PATH: ':memory:',
            PORT: '5288',
            HOST: '127.0.0.1',
            FOLIO_USERS: '{}',
            CHAT_BASE_URL: '',
            EMBEDDING_BASE_URL: '',
          },
          url: 'http://127.0.0.1:5288/api/health',
        },
});
