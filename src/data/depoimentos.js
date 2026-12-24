/* =========================================================================
   DEPOIMENTOS DE CLIENTES
   -------------------------------------------------------------------------
   Começa vazio de propósito: só entra aqui o que um cliente de verdade disse
   e AUTORIZOU publicar. Sem nenhum depoimento autorizado, a seção não aparece
   em lugar nenhum. Passo a passo: docs/DEPOIMENTOS.md.

   Este arquivo vai para o navegador do visitante: não escreva telefone,
   e-mail nem CPF do cliente aqui.

   Modelo (copie para dentro da lista e troque os textos entre < >):

   {
     texto: '<as palavras do cliente, sem melhorar nem completar>',
     nome: '<nome como ele quer aparecer>',
     cargo: '<dono, gerente…>',               // opcional
     loja: '<nome da loja>',
     cidade: '<cidade e estado>',             // opcional
     ramo: 'restaurante-e-lanchonete',        // opcional: slug de shared/ramos.js; aparece também na página do ramo
     foto: '/depoimentos/<arquivo>.webp',     // opcional: imagem quadrada em public/depoimentos
     autorizacao: {                           // obrigatório: sem isto não aparece
       data: '<AAAA-MM-DD>',                  // dia em que o cliente autorizou
       como: '<mensagem no WhatsApp, e-mail ou termo assinado>',
     },
   },
   ========================================================================= */

export const DEPOIMENTOS = [];

const cheio = (valor) => typeof valor === 'string' && valor.trim() !== '';

/** Data AAAA-MM-DD que existe no calendário e não está no futuro. */
function dataValida(valor, hoje) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(valor ?? '')) return false;
  const data = new Date(`${valor}T00:00:00Z`);
  return !Number.isNaN(data.getTime()) && data.toISOString().startsWith(valor) && data <= hoje;
}

/** Tem texto, nome, loja e a autorização completa do cliente. */
export function autorizado(item, hoje = new Date()) {
  return (
    cheio(item?.texto) &&
    cheio(item.nome) &&
    cheio(item.loja) &&
    dataValida(item.autorizacao?.data, hoje) &&
    cheio(item.autorizacao.como)
  );
}

/** Os que podem ser publicados; com `ramo`, só os daquele ramo. */
export const depoimentosVisiveis = (lista = DEPOIMENTOS, ramo = '') =>
  lista.filter((item) => autorizado(item) && (!ramo || item.ramo === ramo));
