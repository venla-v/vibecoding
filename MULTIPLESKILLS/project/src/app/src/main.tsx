import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './App';
import './styles.css';
import { ensureSeeded } from './data/exerciseLibrary';
import { startAutoSync } from './sync/syncEngine';

void ensureSeeded();
// Ask the browser not to evict our IndexedDB data.
void navigator.storage?.persist?.();
// Background sync (TR-3); returns early while signed out.
startAutoSync();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </StrictMode>,
);

// Offline app shell (NFR-8). Only in production builds; dev uses Vite's live server.
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => void navigator.serviceWorker.register('/sw.js'));
}
