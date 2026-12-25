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
  /** Instalação: preço único (negociável), pago uma vez, junto com a primeira
      cobrança de /assinar. Não depende do número de computadores. */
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

/** Textos de compra (decisões do dono em 25/12/2026), iguais em toda tela. /assinar cobra a instalação junto da primeira cobrança. */
export const INSTALL_NOTE = `A instalação é obrigatória, custa R$ ${PLAN.installPrice} e é paga uma única vez, junto com a primeira cobrança. O preço é negociável: se quiser combinar outro valor, fale com a gente no WhatsApp antes de assinar.`;

/** Onde a cobrança é só da mensalidade (/comprar, pelo Mercado Pago), a instalação é paga à parte. */
export const INSTALL_NOTE_SEPARATE = `A instalação é obrigatória, custa R$ ${PLAN.installPrice} (preço negociável) e é paga uma única vez, à parte da mensalidade: combinamos com você logo na assinatura.`;

/** Depois de assinar, com a instalação já na cobrança. */
export const INSTALL_DONE_NOTE =
  'A instalação está nesta primeira cobrança, uma única vez. Para marcar o dia, fale com a gente pelo WhatsApp.';

export const REFUND_PITCH = '7 dias para testar: se não gostar, devolvemos tudo';

/** Cancelamento e devolução, igual nos preços, na assinatura e nos termos. */
export const CANCEL_NOTE =
  'Cancele quando quiser. Em até 7 dias da assinatura, devolvemos tudo o que você pagou, inclusive a instalação: é só pedir pelo WhatsApp ou por e-mail. Depois disso, as próximas cobranças param e você usa até o fim do período já pago, sem devolução.';

export function formatBRL(value) {
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  }).format(value);
}
