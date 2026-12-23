import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

/* Inter (licença OFL) servida pelo próprio site: o CSP só permite fonte de 'self' (P-002). */
import '@fontsource-variable/inter';
import './styles/tokens.css';
import './styles/base.css';
import './styles/components.css';
import './styles/sections.css';
import './styles/overlays.css';
import './styles/panel.css';
import './styles/store.css';
import './styles/subscribe.css';
import './styles/sistema.css';
import './styles/showcase.css';
import './styles/pdv.css';
import './styles/security.css';
import './styles/consent.css';

import App from './App.jsx';
import ErrorBoundary from './components/ErrorBoundary.jsx';

/* Depois de uma publicação, a aba aberta ainda aponta para arquivos da versão
   anterior: ao abrir uma tela sob demanda, recarrega uma vez e pega a nova. */
window.addEventListener('vite:preloadError', (event) => {
  try {
    if (Date.now() - Number(sessionStorage.getItem('todai-recarregou') ?? 0) < 60_000) return;
    sessionStorage.setItem('todai-recarregou', String(Date.now()));
  } catch {
    return;
  }
  event.preventDefault();
  window.location.reload();
});

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StrictMode>
);
