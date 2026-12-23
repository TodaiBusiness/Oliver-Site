import { useSyncExternalStore } from 'react';

/**
 * Tema que está valendo agora na tela: 'claro' ou 'escuro' (os sufixos das
 * capturas). Segue a mesma regra do CSS: a escolha em `data-theme` vence; sem
 * escolha, vale a preferência do aparelho. Serve para baixar só a imagem do
 * tema em uso, em vez das duas.
 */
const LIGHT_QUERY = '(prefers-color-scheme: light)';

export function activeTheme(choice, systemIsLight) {
  if (choice === 'light') return 'claro';
  if (choice === 'dark') return 'escuro';
  return systemIsLight ? 'claro' : 'escuro';
}

const snapshot = () =>
  activeTheme(document.documentElement.getAttribute('data-theme'), Boolean(window.matchMedia?.(LIGHT_QUERY).matches));

/* Uma escuta só para todas as imagens da página. */
const listeners = new Set();
let stop = null;

function start() {
  const notify = () => listeners.forEach((listener) => listener());
  const query = window.matchMedia?.(LIGHT_QUERY);
  const observer = new MutationObserver(notify);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  query?.addEventListener?.('change', notify);
  return () => {
    observer.disconnect();
    query?.removeEventListener?.('change', notify);
  };
}

function subscribe(listener) {
  listeners.add(listener);
  stop ??= start();
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) {
      stop?.();
      stop = null;
    }
  };
}

export default function useActiveTheme() {
  return useSyncExternalStore(subscribe, snapshot, () => 'escuro');
}
