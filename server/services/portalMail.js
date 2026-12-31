/* =========================================================================
   Textos dos e-mails do portal da loja (texto puro + HTML simples).
   O HTML usa só estilo inline e tabela (é o que cliente de e-mail aceita) e
   TUDO que vem de fora (nome da loja, motivo, nome da pessoa) é escapado.
   ========================================================================= */

import { cleanDisplayName } from './mailer.js';

const esc = (value) =>
  String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

const brl = (value) =>
  Number.isFinite(value) ? value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }) : null;

/** Casca comum: título, parágrafos, botão opcional e rodapé. */
function layout({ store, title, paragraphs, action, footer }) {
  const body = paragraphs.map((p) => `<p style="margin:0 0 14px;font-size:16px;line-height:1.5;color:#1f2937">${esc(p)}</p>`).join('');
  const button = action
    ? `<p style="margin:22px 0"><a href="${esc(action.url)}" style="background:#1d4ed8;color:#ffffff;text-decoration:none;padding:12px 20px;border-radius:8px;font-weight:600;display:inline-block">${esc(action.label)}</a></p>
       <p style="margin:0 0 14px;font-size:13px;color:#6b7280">Se o botão não abrir, copie este endereço: ${esc(action.url)}</p>`
    : '';
  return (
    `<!doctype html><html lang="pt-BR"><body style="margin:0;padding:24px;background:#f3f4f6;font-family:Arial,Helvetica,sans-serif">` +
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center">` +
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#ffffff;border-radius:12px;padding:28px">` +
    `<tr><td><p style="margin:0 0 6px;font-size:13px;color:#6b7280">${esc(store ?? 'Loja')}</p>` +
    `<h1 style="margin:0 0 18px;font-size:22px;line-height:1.3;color:#111827">${esc(title)}</h1>` +
    `${body}${button}` +
    `<p style="margin:18px 0 0;font-size:12px;color:#6b7280">${esc(footer)}</p></td></tr></table></td></tr></table></body></html>`
  );
}

const FOOTER = 'Você recebeu este e-mail porque tem conta no portal desta loja. Feito com TODAI.';

const PEDIDO_TITULOS = {
  recebido: 'Recebemos o seu pedido',
  aceito: 'A loja aceitou o seu pedido',
  em_preparo: 'Seu pedido está em preparo',
  pronto: 'Seu pedido está pronto',
  entregue: 'Seu pedido foi concluído',
  recusado: 'A loja não pôde aceitar o seu pedido',
  cancelado: 'Seu pedido foi cancelado',
};

/**
 * Primeiro nome para a saudação. Quem marca escolhe o nome E o e-mail de destino: só letras passam, senão
 * "www.site.com" no lugar do nome viraria um link enviado em nome da loja.
 */
function primeiroNome(name) {
  const first = String(name ?? '').trim().split(/\s+/)[0];
  return /^[\p{L}\p{M}'’-]{1,40}$/u.test(first) ? first : '';
}

export function eventMessage({ store, name, tipo, estado, motivo, pedido, url }) {
  const lojaNome = cleanDisplayName(store, 60) || 'a loja';
  const first = primeiroNome(name);
  const greeting = first ? `Olá, ${first}.` : 'Olá.';

  if (tipo === 'conta') {
    const ativa = estado === 'ativa';
    const bloqueada = estado === 'bloqueada';
    const title = ativa ? 'Seu cadastro foi aprovado' : bloqueada ? 'Não foi possível liberar o seu cadastro' : 'Seu cadastro está em análise';
    const paragraphs = [
      greeting,
      ativa
        ? `${lojaNome} aprovou o seu cadastro. Os preços da sua conta já aparecem no catálogo.`
        : bloqueada
          ? `${lojaNome} não conseguiu liberar o seu cadastro. Fale diretamente com a loja para entender o motivo.`
          : `${lojaNome} está analisando o seu cadastro. Avisaremos quando houver novidade.`,
    ];
    return {
      subject: `${lojaNome}: ${title.toLowerCase()}`,
      text: `${paragraphs.join('\n\n')}\n\n${ativa ? `Abrir o catálogo: ${url}\n\n` : ''}${FOOTER}\n`,
      html: layout({ store: lojaNome, title, paragraphs, action: ativa ? { label: 'Abrir o catálogo', url } : null, footer: FOOTER }),
    };
  }

  const ref = pedido?.referencia ? ` ${pedido.referencia}` : '';
  const title = `${PEDIDO_TITULOS[estado] ?? 'Atualização do seu pedido'}`;
  const paragraphs = [greeting, `${title}${ref ? ` (pedido${ref})` : ''} em ${lojaNome}.`];
  if (estado === 'recusado' && motivo) paragraphs.push(`Motivo informado pela loja: ${motivo}`);
  if (estado === 'cancelado' && motivo) paragraphs.push(`Observação: ${motivo}`);
  const total = brl(pedido?.total);
  if (total && ['recebido', 'aceito'].includes(estado)) paragraphs.push(`Total do pedido: ${total}. O pagamento é feito na entrega ou na retirada.`);
  return {
    subject: `${lojaNome}: ${title.toLowerCase()}${ref ? ` (pedido${ref})` : ''}`,
    text: `${paragraphs.join('\n\n')}\n\nAcompanhar o pedido: ${url}\n\n${FOOTER}\n`,
    html: layout({ store: lojaNome, title, paragraphs, action: { label: 'Acompanhar o pedido', url }, footer: FOOTER }),
  };
}

export function resetMessage({ store, name, link }) {
  const lojaNome = cleanDisplayName(store, 60) || 'a loja';
  const first = primeiroNome(name);
  const paragraphs = [
    first ? `Olá, ${first}.` : 'Olá.',
    `Recebemos um pedido para redefinir a senha da sua conta em ${lojaNome}. Use o botão abaixo em até 30 minutos.`,
    'Se você não pediu isso, ignore este e-mail: sua senha continua a mesma.',
  ];
  return {
    subject: `${lojaNome}: redefinir a sua senha`,
    text: `${paragraphs[0]}\n\n${paragraphs[1]}\n\n${link}\n\n${paragraphs[2]}\n\n${FOOTER}\n`,
    html: layout({ store: lojaNome, title: 'Redefinir a sua senha', paragraphs, action: { label: 'Criar nova senha', url: link }, footer: FOOTER }),
  };
}

export function duplicateMessage({ store, name, loginUrl, resetUrl }) {
  const lojaNome = cleanDisplayName(store, 60) || 'a loja';
  const first = primeiroNome(name);
  const paragraphs = [
    first ? `Olá, ${first}.` : 'Olá.',
    `Alguém tentou criar uma conta em ${lojaNome} com este e-mail, mas ele já tem cadastro. Se foi você, é só entrar. Se esqueceu a senha, peça uma nova pelo link abaixo.`,
    'Se não foi você, ignore este e-mail: nada foi alterado.',
  ];
  return {
    subject: `${lojaNome}: você já tem conta`,
    text: `${paragraphs[0]}\n\n${paragraphs[1]}\n\nEntrar: ${loginUrl}\nEsqueci a senha: ${resetUrl}\n\n${paragraphs[2]}\n\n${FOOTER}\n`,
    html: layout({ store: lojaNome, title: 'Você já tem conta', paragraphs, action: { label: 'Entrar na minha conta', url: loginUrl }, footer: FOOTER }),
  };
}

/* --------------------------------------------------------------- agendamento */

const TZ = 'America/Sao_Paulo';

/** Instante (ms) de um início. Sem fuso na entrada = já é hora de Brasília. Inválido = `null`. */
export function instanteBrasilia(inicio) {
  if (typeof inicio !== 'string') return null;
  let ms;
  if (/(?:Z|[+-]\d{2}:\d{2})$/.test(inicio)) {
    ms = Date.parse(inicio);
  } else {
    const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(inicio);
    if (!m) return null;
    /* Brasília não tem horário de verão desde 2019: UTC-3 fixo. */
    ms = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4] + 3, +m[5]);
  }
  return Number.isNaN(ms) ? null : ms;
}

/** "sexta-feira, 20/11/2026 às 09:00" em hora de Brasília. */
export function formatBrasilia(inicio) {
  const instant = instanteBrasilia(inicio);
  if (instant === null) return null;
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('pt-BR', { timeZone: TZ, weekday: 'long', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
      .formatToParts(instant)
      .map((p) => [p.type, p.value])
  );
  return `${parts.weekday}, ${parts.day}/${parts.month}/${parts.year} às ${parts.hour}:${parts.minute}`;
}

const AGENDAMENTO_TITULOS = {
  solicitado: 'Recebemos o seu pedido de agendamento',
  confirmado: 'Seu agendamento foi confirmado',
  recusado: 'A loja não pôde confirmar o seu agendamento',
  cancelado_cliente: 'Seu agendamento foi cancelado',
  cancelado_loja: 'A loja cancelou o seu agendamento',
  remarcado: 'Seu agendamento foi remarcado',
};

const FOOTER_AGENDA = 'Você recebeu este e-mail porque ele foi informado ao marcar um horário nesta loja. Se não foi você, é só ignorar. Feito com TODAI.';
/* A sessão de quem marcou sem cadastro vive no aparelho: em outro, o link pede para entrar. */
const SO_NO_APARELHO = 'Para ver, remarcar ou cancelar, abra o link no mesmo aparelho em que você marcou.';

/** `convidado`: marcou sem cadastro. `lembrete`: já há lembrete agendado para a véspera. */
export function agendamentoMessage({ store, name, estado, motivo, agendamento, inicio, url, convidado = false, lembrete = false }) {
  const footer = convidado ? FOOTER_AGENDA : FOOTER;
  const lojaNome = cleanDisplayName(store, 60) || 'a loja';
  const first = primeiroNome(name);
  const title = AGENDAMENTO_TITULOS[estado] ?? 'Atualização do seu agendamento';
  const ref = agendamento?.referencia ? ` ${agendamento.referencia}` : '';
  const quando = formatBrasilia(inicio ?? agendamento?.inicio);
  const servicos = (agendamento?.servicos ?? []).map((s) => s.nome).filter(Boolean).join(', ');
  const paragraphs = [first ? `Olá, ${first}.` : 'Olá.', `${title} em ${lojaNome}${ref ? ` (agendamento${ref})` : ''}.`];
  if (servicos) paragraphs.push(`Serviço: ${servicos}.`);
  if (agendamento?.profissionalNome) paragraphs.push(`Profissional: ${agendamento.profissionalNome}.`);
  if (quando) paragraphs.push(`${estado === 'recusado' || estado === 'cancelado_cliente' || estado === 'cancelado_loja' ? 'Horário que era' : 'Horário'}: ${quando} (horário de Brasília).`);
  if (estado === 'solicitado') paragraphs.push('O horário fica reservado para você até a loja confirmar. Avisaremos por e-mail.');
  if (estado === 'recusado' && motivo) paragraphs.push(`Motivo informado pela loja: ${motivo}`);
  if ((estado === 'cancelado_loja' || estado === 'remarcado') && motivo) paragraphs.push(`Observação da loja: ${motivo}`);
  if (estado === 'recusado' || estado === 'cancelado_loja') paragraphs.push('Se quiser, escolha outro horário pelo portal.');
  if (lembrete && (estado === 'confirmado' || estado === 'remarcado')) paragraphs.push('Um dia antes, mandamos um lembrete para este e-mail.');
  if (convidado && ['solicitado', 'confirmado', 'remarcado'].includes(estado)) paragraphs.push(SO_NO_APARELHO);
  return {
    subject: `${lojaNome}: ${title.toLowerCase()}${ref ? ` (agendamento${ref})` : ''}`,
    text: `${paragraphs.join('\n\n')}\n\nVer o agendamento: ${url}\n\n${footer}\n`,
    html: layout({ store: lojaNome, title, paragraphs, action: { label: 'Ver o agendamento', url }, footer }),
  };
}

const AGENDA_LOJA_TITULOS = {
  marcado: 'Seu horário está marcado',
  remarcado: 'Seu horário mudou',
  cancelado: 'Seu horário foi cancelado',
};
const FOOTER_LOJA = 'Você recebeu este e-mail porque ele está no seu cadastro nesta loja. Se não quiser mais receber, avise a loja. Feito com TODAI.';

/** Horário marcado pela própria loja: não existe no portal, então não há link para abrir. `outros`: as demais datas de uma série. */
export function agendaLojaMessage({ store, nome, estado, inicio, outros = [], servicos = [], profissional = '', now = Date.now() }) {
  const lojaNome = cleanDisplayName(store, 60);
  const first = primeiroNome(nome);
  const lembrete = estado === 'lembrete';
  const title = lembrete ? tituloDoLembrete(inicio, now) : AGENDA_LOJA_TITULOS[estado];
  const cancelado = estado === 'cancelado';
  const paragraphs = [first ? `Olá, ${first}.` : 'Olá.', lembrete ? `Passando para lembrar do seu horário em ${lojaNome}.` : `${title} em ${lojaNome}.`];
  if (servicos.length) paragraphs.push(`Serviço: ${servicos.join(', ')}.`);
  if (profissional && !cancelado) paragraphs.push(`Profissional: ${profissional}.`);
  const datas = [inicio, ...outros].map(formatBrasilia).filter(Boolean);
  if (datas.length > 1) paragraphs.push(`${cancelado ? 'Horários que eram' : 'Horários'} (de Brasília): ${datas.join('; ')}.`);
  else paragraphs.push(`${cancelado ? 'Horário que era' : estado === 'remarcado' ? 'Novo horário' : 'Horário'}: ${datas[0]} (horário de Brasília).`);
  paragraphs.push(cancelado ? 'Para marcar de novo, fale com a loja.' : 'Não vai conseguir vir? Avise a loja.');
  return {
    subject: `${lojaNome}: ${title.charAt(0).toLowerCase()}${title.slice(1)}`,
    text: `${paragraphs.join('\n\n')}\n\n${FOOTER_LOJA}\n`,
    html: layout({ store: lojaNome, title, paragraphs, action: null, footer: FOOTER_LOJA }),
  };
}

const DIA_BRASILIA = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' });

/** O título diz o dia de verdade: se o envio atrasou, "hoje" em vez de "amanhã". */
function tituloDoLembrete(inicio, now) {
  const dias = Math.round((Date.parse(DIA_BRASILIA.format(instanteBrasilia(inicio))) - Date.parse(DIA_BRASILIA.format(now))) / 86400000);
  const quando = formatBrasilia(inicio);
  /* Loja fechada na véspera: o lembrete sai antes, com o dia da semana. */
  return dias > 1 ? `Lembrete do seu horário: ${quando.replace(/\/\d{4}/, '')}` : `Seu horário é ${dias <= 0 ? 'hoje' : 'amanhã'}, às ${quando.slice(-5)}`;
}

/** Lembrete da véspera. */
export function lembreteMessage({ store, name, agendamento, url, convidado = false, now = Date.now() }) {
  const footer = convidado ? FOOTER_AGENDA : FOOTER;
  const lojaNome = cleanDisplayName(store, 60) || 'a loja';
  const first = primeiroNome(name);
  const quando = formatBrasilia(agendamento.inicio);
  const title = tituloDoLembrete(agendamento.inicio, now);
  const servicos = agendamento.servicos.map((s) => s.nome).filter(Boolean).join(', ');
  const paragraphs = [first ? `Olá, ${first}.` : 'Olá.', `Passando para lembrar do seu horário em ${lojaNome}.`];
  if (servicos) paragraphs.push(`Serviço: ${servicos}.`);
  if (agendamento.profissionalNome) paragraphs.push(`Profissional: ${agendamento.profissionalNome}.`);
  paragraphs.push(`Horário: ${quando} (horário de Brasília).`);
  /* Na véspera o prazo da loja para mexer sozinho pode já ter passado (o padrão dela é 24 h): só promete o que o link faz. */
  const podeMexer = agendamento.podeCancelar !== false;
  paragraphs.push(podeMexer ? 'Não vai conseguir vir? Avise a loja, ou remarque ou cancele pelo link abaixo.' : 'Não vai conseguir vir? Fale com a loja o quanto antes.');
  if (convidado) paragraphs.push(podeMexer ? SO_NO_APARELHO : 'Para ver o agendamento, abra o link no mesmo aparelho em que você marcou.');
  return {
    subject: `${lojaNome}: ${title.charAt(0).toLowerCase()}${title.slice(1)}`,
    text: `${paragraphs.join('\n\n')}\n\nVer o agendamento: ${url}\n\n${footer}\n`,
    html: layout({ store: lojaNome, title, paragraphs, action: { label: 'Ver o agendamento', url }, footer }),
  };
}
