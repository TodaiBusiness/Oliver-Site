/* Desenha um componente do site em HTML, no Node, com a mesma leitura de JSX do Vite. */
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { createServer } from 'vite';
import { join } from 'node:path';

export async function abrirVite(plugins = []) {
  const vite = await createServer({
    plugins,
    root: join(import.meta.dirname, '..'),
    server: { middlewareMode: true, watch: null, hmr: false, ws: false },
    appType: 'custom',
    logLevel: 'error',
    optimizeDeps: { noDiscovery: true },
  });
  return {
    fechar: () => vite.close(),
    carregar: (caminho) => vite.ssrLoadModule(caminho),
    html: (Componente, props = {}, rota = '/') =>
      renderToStaticMarkup(createElement(MemoryRouter, { initialEntries: [rota] }, createElement(Componente, props))),
  };
}
