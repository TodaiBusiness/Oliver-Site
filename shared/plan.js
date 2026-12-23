/* =========================================================================
   Plano à venda.
   -------------------------------------------------------------------------
   ATENÇÃO: o preço que vale é o que a API de licenciamento calcula na hora de
   criar a cobrança (plano "Cloud" no banco dela). Estes números só servem para
   mostrar o valor estimado ao visitante; se um mudar, o outro precisa mudar
   junto. A API confere no checkout, então um valor desatualizado aqui nunca
   vira cobrança errada, só uma estimativa errada na tela.
   ========================================================================= */

export const PLAN = Object.freeze({
  name: 'TODAI',
  /** Mensalidade com o computador incluído. */
  basePrice: 150,
  /** Instalação a partir deste valor, paga uma vez; varia com o número de
      computadores. Só informativo no site: não entra na cobrança online. */
  installPrice: 550,
  /** Dias que o sistema funciona sem falar com a API (168 h em SecurityOptions, na API de licenciamento). */
  offlineDays: 7,
  includedDevices: 1,
  /** Por computador a mais. */
  extraDevicePrice: 30,
  /** Teto do formulário de compra; acima disso é negociação pelo WhatsApp. */
  maxDevices: 20,
});

/** Mensalidade estimada para `devices` computadores. */
export function monthlyPrice(devices, plan = PLAN) {
  const count = Math.max(plan.includedDevices, Math.trunc(Number(devices) || 0));
  return plan.basePrice + (count - plan.includedDevices) * plan.extraDevicePrice;
}

/** A instalação é obrigatória e cobrada à parte (decisão do dono em 23/12/2026): mesmo texto em toda tela de compra. */
export const INSTALL_NOTE = `A instalação é obrigatória e cobrada à parte, uma única vez, antes de começar a usar: a partir de R$ ${PLAN.installPrice}. O valor certo é combinado com você, conforme o número de computadores.`;

export function formatBRL(value) {
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  }).format(value);
}
