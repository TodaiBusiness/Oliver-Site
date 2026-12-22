/* Lembrete do agendamento: um dia antes. O servidor agenda o e-mail e a tela só promete o que ele vai mandar. */

export const LEMBRETE_ANTES_MS = 24 * 60 * 60 * 1000;
/** Marcado em cima da hora: o lembrete chegaria junto com a confirmação, então não há lembrete. */
export const LEMBRETE_FOLGA_MS = 3 * 60 * 60 * 1000;

/** Instante (ms) do lembrete de um atendimento, ou `null` quando já está perto demais. */
export function horaDoLembrete(inicioMs, nowMs = Date.now()) {
  if (!Number.isFinite(inicioMs)) return null;
  const quando = inicioMs - LEMBRETE_ANTES_MS;
  return quando >= nowMs + LEMBRETE_FOLGA_MS ? quando : null;
}
