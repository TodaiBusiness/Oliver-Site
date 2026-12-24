/* =========================================================================
   Compra no Pix que está esperando o pagamento.
   -------------------------------------------------------------------------
   Fica guardada só na aba (sessionStorage) para que recarregar a página volte
   ao mesmo Pix, sem mandar a compra de novo. Guarda o código do Pix, o valor e
   os prazos; nenhum dado da pessoa ou da empresa.
   ========================================================================= */

const KEY = 'todai-pix';
/** O Pix pode valer um dia inteiro; o dobro disso cobre também a confirmação. */
const KEEP_MS = 48 * 60 * 60 * 1000;

/** Depois do prazo, por quanto tempo ainda se espera um pagamento feito no último minuto. */
export const GRACE_MS = 60 * 1000;
export const POLL_MS = 5000;
const POLL_MAX_MS = 30 * 1000;

/** Próxima consulta: a cada 5 s; com falhas seguidas, vai dobrando até 30 s. */
export const pollDelay = (failures) => Math.min(POLL_MAX_MS, POLL_MS * 2 ** Math.min(failures, 5));

/** Resposta da compra no formato que a tela guarda. O prazo vira hora local a partir da contagem do servidor. */
export function toPurchase(result, now = Date.now()) {
  const { pix, ...rest } = result;
  return {
    ...rest,
    purchaseId: pix.purchaseId,
    payload: pix.payload,
    qrCodeImage: pix.qrCodeImage,
    pixAmount: pix.amount,
    deadline: now + pix.expiresInSeconds * 1000,
    createdAt: now,
    state: 'awaiting_pix',
  };
}

const valid = (data, now) =>
  data && typeof data === 'object' &&
  typeof data.purchaseId === 'string' && typeof data.payload === 'string' &&
  Number.isFinite(data.pixAmount) && Number.isFinite(data.deadline) && Number.isFinite(data.createdAt) &&
  now - data.createdAt < KEEP_MS &&
  ['awaiting_pix', 'paid', 'expired'].includes(data.state);

export function loadPurchase(now = Date.now()) {
  try {
    const data = JSON.parse(sessionStorage.getItem(KEY) ?? 'null');
    if (valid(data, now)) return data;
    sessionStorage.removeItem(KEY);
  } catch {
    /* Sem armazenamento ou conteúdo mexido: começa do zero. */
  }
  return null;
}

export function savePurchase(purchase) {
  try {
    if (purchase) sessionStorage.setItem(KEY, JSON.stringify(purchase));
    else sessionStorage.removeItem(KEY);
  } catch {
    /* Sem armazenamento: vale até recarregar a página. */
  }
}

/** '4:05' ou '1:04:05', para o tempo que falta. */
export function countdown(ms) {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const pad = (n) => String(n).padStart(2, '0');
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  return hours ? `${hours}:${pad(minutes)}:${pad(total % 60)}` : `${minutes}:${pad(total % 60)}`;
}

/** Dia e hora do prazo: só a hora quando é hoje. */
export function deadlineLabel(deadline, now = Date.now()) {
  const end = new Date(deadline);
  const time = end.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  if (end.toDateString() === new Date(now).toDateString()) return `${time} de hoje`;
  return `${time} do dia ${end.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })}`;
}
