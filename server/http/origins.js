/* =========================================================================
   Lista de origens aceitas na conferência de Origin (defesa de CSRF), usada
   pelo server.js. Tira espaços, barra final e
   duplicatas: o navegador manda `Origin: https://site.com`, sem barra.
   Com `exigir`, produção sem nenhuma origem falha fechado (derruba o boot);
   fora de produção só avisa.
   ========================================================================= */

/* Origens de produção da TODAI. Valem com NODE_ENV=production quando
   ALLOWED_ORIGINS não diz outra coisa, para a VPS não depender de variável.
   O domínio oficial é todaibusiness.com; todai.com.br fica só como origem extra
   (quem ainda chega pelo endereço antigo, enquanto o redirecionamento existir). */
const ORIGENS_PRODUCAO = [
  'https://todaibusiness.com',
  'https://www.todaibusiness.com',
  'https://todai.com.br',
  'https://www.todai.com.br',
];

export function parseAllowedOrigins(env = process.env, { exigir = false } = {}) {
  const origens = [...(env.ALLOWED_ORIGINS ?? '').split(','),
    ...(env.NODE_ENV === 'production' ? ORIGENS_PRODUCAO : [])]
    .map((origin) => origin.trim().replace(/\/+$/, ''))
    .filter(Boolean)
    .filter((origin, indice, lista) => lista.indexOf(origin) === indice);

  if (exigir && !origens.length) {
    const aviso =
      'ALLOWED_ORIGINS vazio: a conferência de ' +
      'Origin (defesa de CSRF) ficaria desligada. Defina ALLOWED_ORIGINS com a ' +
      'URL pública do site, sem barra final.';
    if (env.NODE_ENV === 'production') throw new Error(`[server] ${aviso}`);
    console.warn(`[server] ${aviso}`);
  }
  return origens;
}
