/* =========================================================================
   Escolhas da assinatura: ciclo, forma de pagamento e adicionais.
   -------------------------------------------------------------------------
   Funções puras, usadas pela tela e pelo servidor do site. O que está à venda
   e por quanto quem diz é a API (cotação); aqui fica só o formato.
   ========================================================================= */

export const CYCLES = Object.freeze(['monthly', 'yearly']);
export const METHODS = Object.freeze(['card', 'pix']);
/** Mais adicionais do que existem, com folga: só um teto para pedido malfeito. */
export const MAX_ADDONS = 12;

const KIND = /^[a-z0-9_]{1,40}$/;
export const isAddonKind = (value) => typeof value === 'string' && KIND.test(value);

/**
 * Lê ciclo, forma e adicionais (lista, ou texto separado por vírgula na
 * cotação). Ausente vale o de sempre: mensal, no cartão, sem adicional.
 * Devolve `{ choice, errors }`; os adicionais saem sem repetir e em ordem.
 */
export function readChoice({ cycle, method, addons } = {}) {
  const errors = {};
  const choice = { cycle: cycle ?? 'monthly', method: method ?? 'card', addons: [] };
  if (!CYCLES.includes(choice.cycle)) errors.cycle = 'Escolha mensal ou anual.';
  if (!METHODS.includes(choice.method)) errors.method = 'Escolha cartão ou Pix.';

  const list = typeof addons === 'string' ? addons.split(',').filter(Boolean) : (addons ?? []);
  if (!Array.isArray(list) || list.length > MAX_ADDONS || !list.every(isAddonKind)) {
    errors.addons = 'Confira os adicionais escolhidos.';
  } else {
    choice.addons = [...new Set(list)].sort();
  }
  return { choice, errors };
}

/** Só o que foge do padrão vai para a API: a versão antiga dela recebe o pedido de sempre. */
export function choiceParams({ cycle, method, addons }) {
  return {
    ...(cycle !== 'monthly' ? { cycle } : {}),
    ...(method !== 'card' ? { method } : {}),
    ...(addons.length ? { addons } : {}),
  };
}

/** O que dá para pagar em cada ciclo, conforme `options` da cotação. O cartão sempre pode. */
export const methodsFor = (options, cycle) =>
  (cycle === 'yearly' ? options?.pixYearly : options?.pixMonthly) ? ['card', 'pix'] : ['card'];

/** Escolha que o servidor não vende (mais) volta para a de sempre. */
export function allowedChoice(choice, { options, addons } = {}) {
  const cycle = choice.cycle === 'yearly' && options?.yearly ? 'yearly' : 'monthly';
  const kinds = (addons ?? []).map((addon) => addon.kind);
  return {
    cycle,
    method: methodsFor(options, cycle).includes(choice.method) ? choice.method : 'card',
    addons: choice.addons.filter((kind) => kinds.includes(kind)),
  };
}

/** A cotação fala mesmo da escolha feita? Estimativa local ou API antiga só servem para a escolha de sempre. */
export function quoteMatches(quote, { cycle, method, addons }) {
  if (!quote) return false;
  const selected = (quote.addons ?? []).filter((addon) => addon.selected).map((addon) => addon.kind).sort();
  return (
    (quote.cycle ?? 'monthly') === cycle &&
    (quote.method ?? 'card') === method &&
    selected.length === addons.length &&
    selected.every((kind, index) => kind === [...addons].sort()[index])
  );
}
