import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import './index.css';

function renderBootFallback(reason: string): void {
  const rootEl = document.getElementById('root');
  if (!rootEl || rootEl.childElementCount > 0) return;

  const wrapper = document.createElement('div');
  wrapper.style.cssText =
    'min-height:100vh;background:#050816;color:#f1f5f9;display:flex;align-items:center;justify-content:center;padding:24px;font-family:system-ui,-apple-system,sans-serif;';

  const card = document.createElement('div');
  card.style.cssText =
    'max-width:520px;width:100%;background:#0b1128;border:1px solid rgba(34,211,238,0.3);border-radius:14px;padding:24px;';

  const heading = document.createElement('h2');
  heading.textContent = 'The Memory Museum — Startup Notice';
  heading.style.cssText = 'margin:0 0 10px 0;font-size:20px;color:#67e8f9;';

  const msg = document.createElement('p');
  msg.textContent = reason;
  msg.style.cssText = 'margin:0 0 16px 0;font-size:14px;line-height:1.5;color:#cbd5e1;';

  const btn = document.createElement('button');
  btn.type = 'button';
  btn.textContent = 'Reload Museum';
  btn.style.cssText =
    'background:#22d3ee;color:#020617;border:none;border-radius:8px;padding:8px 16px;font-weight:600;cursor:pointer;';
  btn.addEventListener('click', () => window.location.reload());

  card.appendChild(heading);
  card.appendChild(msg);
  card.appendChild(btn);
  wrapper.appendChild(card);
  rootEl.replaceChildren(wrapper);
}

window.addEventListener('error', (event) => {
  const rootEl = document.getElementById('root');
  if (rootEl && rootEl.childElementCount === 0) {
    renderBootFallback(event.message || 'A startup script error prevented the museum from loading.');
  }
});

window.addEventListener('unhandledrejection', (event) => {
  const rootEl = document.getElementById('root');
  if (rootEl && rootEl.childElementCount === 0) {
    const reason =
      event.reason instanceof Error
        ? event.reason.message
        : String(event.reason || 'Startup module load failed.');
    renderBootFallback(reason);
  }
});

declare global {
  interface Window {
    __MUSEUM_MOUNTED__?: boolean;
  }
}

const container = document.getElementById('root');
if (container) {
  try {
    createRoot(container).render(
      <StrictMode>
        <ErrorBoundary>
          <App />
        </ErrorBoundary>
      </StrictMode>,
    );
    window.__MUSEUM_MOUNTED__ = true;
  } catch (err) {
    renderBootFallback(err instanceof Error ? err.message : 'Unable to start The Memory Museum.');
  }
}
