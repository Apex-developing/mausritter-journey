import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App.tsx';
import { initPlatform } from './platform';
import { loadManifest } from './assets/manifest';

// Платформа й маніфест асетів — паралельно, до першого рендеру.
void Promise.allSettled([initPlatform(), loadManifest()]).finally(() => {
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
});
