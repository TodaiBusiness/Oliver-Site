/* =========================================================================
   Normalização do caminho da API.

   As rotas são declaradas como /api/... e o servidor Node (server.js) recebe o
   caminho como o navegador mandou. Esta função só protege o roteador de uma
   entrada inválida (vazia ou que não é texto), devolvendo a raiz.
   ========================================================================= */

export function normalizeApiPath(pathname) {
  if (typeof pathname !== 'string' || !pathname) return '/';
  return pathname;
}
