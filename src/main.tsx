import {createRoot} from 'react-dom/client';
import {registerSW} from 'virtual:pwa-register';
import App from './App.tsx';
import {ErrorBoundary} from './components/ErrorBoundary.tsx';
import './index.css';

if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  registerSW({
    immediate: false,
    onNeedReload: () => {
      // Never force-reload active upload or printing sessions; updates apply on next open.
    },
    onNeedRefresh: () => {
      // Allow new versions to activate cleanly on the next fresh load.
    },
  });
}

createRoot(document.getElementById('root')!).render(
  <ErrorBoundary>
    <App />
  </ErrorBoundary>
);
