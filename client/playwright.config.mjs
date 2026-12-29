import { defineConfig } from '@playwright/test';
export default defineConfig({
  testDir: './e2e',
  workers: 1,
  use: {
    baseURL: 'http://127.0.0.1:5288',
    channel: process.env.FOLIO_BROWSER || undefined,
    viewport: { width: 1584, height: 992 },
  },
  webServer: {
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
