/* Escolhas do agendamento guardadas enquanto a pessoa entra ou cria a conta (loja que pede cadastro).
   Só nesta aba, por meia hora, e sem telefone nem e-mail. O horário é conferido de novo ao enviar. */

const VALE_MS = 30 * 60 * 1000;
const chave = (slug) => `todai-portal-agenda:${slug}`;
const texto = (v, max) => (typeof v === 'string' ? v.slice(0, max) : '');

export function guardarRascunho(slug, dados, nowMs = Date.now()) {
  try {
    sessionStorage.setItem(chave(slug), JSON.stringify({ ...dados, em: nowMs }));
  } catch {
    /* sem armazenamento: a pessoa escolhe de novo */
  }
}

export function apagarRascunho(slug) {
  try {
    sessionStorage.removeItem(chave(slug));
  } catch {
    /* nada a apagar */
  }
}

/** Rascunho ainda válido para a agenda publicada agora, ou `null`. */
export function lerRascunho(slug, agenda, nowMs = Date.now()) {
  try {
    const r = JSON.parse(sessionStorage.getItem(chave(slug)) ?? 'null');
    if (!r || !(nowMs - r.em >= 0 && nowMs - r.em < VALE_MS) || !Array.isArray(r.servicos)) return null;
    const servicos = r.servicos.filter((id) => agenda.servicos.some((s) => s.id === id));
    if (!servicos.length || servicos.length !== r.servicos.length) return null;
    const slot = r.slot && typeof r.slot.inicio === 'string' && r.slot.profissionalId ? r.slot : null;
    return {
      servicos,
      slot,
      profissionalId: agenda.profissionais.some((p) => p.id === r.profissionalId) ? r.profissionalId : 'qualquer',
      data: /^\d{4}-\d{2}-\d{2}$/.test(r.data) ? r.data : null,
      porte: ['P', 'M', 'G'].includes(r.porte) ? r.porte : '',
      pet: { nome: texto(r.pet?.nome, 60), especie: texto(r.pet?.especie, 20) || 'Cão', raca: texto(r.pet?.raca, 60) },
      observacao: texto(r.observacao, 500),
    };
  } catch {
    return null;
  }
}
