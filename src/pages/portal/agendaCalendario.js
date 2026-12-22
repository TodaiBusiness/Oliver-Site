/* Depois de marcar: levar o horário para o calendário do celular e falar com a loja. Tudo montado aqui, sem serviço externo. */

import { partesBrasilia, quandoEmTexto } from './format.js';

const utc = (ms) => new Date(ms).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
const escapa = (t) => String(t ?? '').replace(/\\/g, '\\\\').replace(/\r\n?|\n/g, '\\n').replace(/([,;])/g, '\\$1');

/** Linha do .ics com no máximo 75 bytes (RFC 5545): o resto continua na linha de baixo, depois de um espaço. */
function dobra(linha) {
  const partes = [];
  let atual = '';
  let bytes = 0;
  for (const c of linha) {
    const n = new TextEncoder().encode(c).length;
    if (bytes + n > 74) {
      partes.push(atual);
      atual = '';
      bytes = 0;
    }
    atual += c;
    bytes += n;
  }
  return [...partes, atual].join('\r\n ');
}

/** O que vai para o calendário; `null` se o horário não for legível. */
export function eventoDoAgendamento(ag, { loja, url }) {
  const inicio = partesBrasilia(ag?.inicio)?.ms;
  if (!Number.isFinite(inicio)) return null;
  const minutos = ag.servicos.reduce((s, sv) => s + (Number.isFinite(sv.duracao) ? sv.duracao : 0), 0) || 30;
  const servicos = ag.servicos.map((s) => s.nome).join(' + ') || 'Agendamento';
  return {
    id: ag.id,
    titulo: `${servicos}, ${loja}`,
    inicio,
    fim: inicio + minutos * 60000,
    detalhes: [
      ag.estado === 'solicitado' ? 'Aguardando a loja confirmar.' : null,
      ag.profissionalNome ? `Com ${ag.profissionalNome}.` : null,
      `Para ver, remarcar ou cancelar: ${url}`,
    ]
      .filter(Boolean)
      .join('\n'),
  };
}

export function linkGoogleAgenda(evento) {
  const q = new URLSearchParams({
    action: 'TEMPLATE',
    text: evento.titulo,
    dates: `${utc(evento.inicio)}/${utc(evento.fim)}`,
    details: evento.detalhes,
  });
  return `https://calendar.google.com/calendar/render?${q}`;
}

/** Arquivo .ics (iPhone, Outlook e outros calendários). */
export function arquivoIcs(evento, nowMs = Date.now()) {
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//TODAI//Agendamento//PT',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:agendamento-${escapa(evento.id)}@todai`,
    `DTSTAMP:${utc(nowMs)}`,
    `DTSTART:${utc(evento.inicio)}`,
    `DTEND:${utc(evento.fim)}`,
    `SUMMARY:${escapa(evento.titulo)}`,
    `DESCRIPTION:${escapa(evento.detalhes)}`,
    'END:VEVENT',
    'END:VCALENDAR',
    '',
  ]
    .map(dobra)
    .join('\r\n');
}

/** Conversa com a loja já com o horário escrito; `null` se a loja não publicou o WhatsApp. */
export function linkWhatsAppDaLoja(whatsapp, ag) {
  const d = String(whatsapp ?? '').replace(/\D/g, '');
  if (d.length < 10) return null;
  const servicos = ag.servicos.map((s) => s.nome).join(' + ') || 'um horário';
  const texto = `Olá! Sobre o meu agendamento ${ag.referencia}: ${servicos}, ${quandoEmTexto(ag.inicio)}.`;
  return `https://wa.me/${d.length <= 11 ? `55${d}` : d}?text=${encodeURIComponent(texto)}`;
}
