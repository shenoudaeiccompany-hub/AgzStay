import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { ErrorBoundary, attemptSingleChunkReload } from '@/components/ErrorBoundary';
import { migrateLegacyStorageKeys } from '@/services/agzstayRepository';
import { LanguageProvider } from '@/utils/i18n';
import { registerServiceWorker } from '@/utils/swRegistration';
import { App } from './App';
import './index.css';

migrateLegacyStorageKeys();
registerServiceWorker();

if (typeof window !== 'undefined') {
  window.addEventListener('vite:preloadError', (event) => {
    event.preventDefault();
    attemptSingleChunkReload();
  });
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <LanguageProvider>
        <App />
      </LanguageProvider>
    </ErrorBoundary>
  </StrictMode>
);

