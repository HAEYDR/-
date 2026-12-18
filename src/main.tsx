import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import './index.css';
import { isNativeCapacitorApp } from './lib/api';

function showFatalBootFallback(title: string, detail: string): void {
  const rootEl = document.getElementById('root');
  if (!rootEl || rootEl.childElementCount > 0) return;

  const wrapper = document.createElement('div');
  wrapper.setAttribute(
    'style',
    'min-height:100vh;padding:24px;display:flex;align-items:center;justify-content:center;background:#0f172a;color:#f8fafc;font-family:system-ui,-apple-system,sans-serif;',
  );

  const card = document.createElement('div');
  card.setAttribute(
    'style',
    'max-width:460px;width:100%;background:#1e293b;border:1px solid #ef4444;border-radius:16px;padding:20px;',
  );

  const heading = document.createElement('h2');
  heading.setAttribute('style', 'margin:0 0 8px 0;font-size:16px;font-weight:700;color:#fca5a5;');
  heading.textContent = title;

  const msg = document.createElement('pre');
  msg.setAttribute(
    'style',
    'margin:0 0 16px 0;padding:12px;background:#0f172a;border-radius:10px;font-size:12px;white-space:pre-wrap;word-break:break-word;color:#e2e8f0;',
  );
  msg.textContent = detail;

  const reloadBtn = document.createElement('button');
  reloadBtn.type = 'button';
  reloadBtn.textContent = 'Reload App / إعادة التشغيل';
  reloadBtn.setAttribute(
    'style',
    'background:#059669;color:#ffffff;border:none;border-radius:8px;padding:10px 16px;font-size:13px;font-weight:700;cursor:pointer;',
  );
  reloadBtn.addEventListener('click', () => window.location.reload());

  card.appendChild(heading);
  card.appendChild(msg);
  card.appendChild(reloadBtn);
  wrapper.appendChild(card);
  rootEl.appendChild(wrapper);
}

window.addEventListener('error', (event) => {
  console.error('Unhandled window error:', event.error || event.message);
  const rootEl = document.getElementById('root');
  if (rootEl && rootEl.childElementCount === 0) {
    showFatalBootFallback(
      'Application Boot Error / خطأ في تشغيل التطبيق',
      event.error?.message || event.message || 'Unknown script error',
    );
  }
});

window.addEventListener('unhandledrejection', (event) => {
  console.error('Unhandled promise rejection:', event.reason);
});

if (!isNativeCapacitorApp() && 'serviceWorker' in navigator) {
  registerSW({
    immediate: true,
    onOfflineReady() {
      // Service worker ready for offline app-shell caching
    },
  });
}

const rootContainer = document.getElementById('root');
if (rootContainer) {
  try {
    createRoot(rootContainer).render(
      <ErrorBoundary>
        <App />
      </ErrorBoundary>,
    );
  } catch (err) {
    showFatalBootFallback(
      'Failed to Mount Application / تعذر تشغيل الواجهة',
      err instanceof Error ? err.message : String(err),
    );
  }
}
