import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App.jsx';
import { request } from './api';

const initial = await request('/health').catch(() => false);
createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App initial={initial} />
  </StrictMode>,
);
