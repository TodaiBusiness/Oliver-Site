/* Formatação e rótulos do portal (pt-BR). */
import { comporEndereco, enderecoIniciado, errosEndereco, partesDoEndereco } from '../../../shared/endereco.js';

const BRL = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const QTY = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 3 });

export const brl = (value) => (Number.isFinite(value) ? BRL.format(value) : '—');
export const qty = (value) => QTY.format(value);

/** `2026-11-18` ou ISO completo → "18/11/2026". */
export function formatDate(value) {
  if (!value) return '';
  const date = /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(`${value}T12:00:00`) : new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString('pt-BR');
}

/** ISO → "18/11/2026 às 09:30". */
export function formatDateTime(value) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return `${date.toLocaleDateString('pt-BR')} às ${date.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`;
}

export const ESTADOS = {
  recebido: { label: 'Recebido', tone: 'info', hint: 'A loja já recebeu o pedido e vai confirmar em breve.' },
  aceito: { label: 'Aceito', tone: 'ok', hint: 'A loja aceitou o pedido.' },
  em_preparo: { label: 'Em preparo', tone: 'ok', hint: 'A loja está separando o seu pedido.' },
  pronto: { label: 'Pronto', tone: 'ok', hint: 'Pedido pronto para retirada ou entrega.' },
  entregue: { label: 'Entregue', tone: 'ok', hint: 'Pedido concluído.' },
  recusado: { label: 'Recusado', tone: 'danger', hint: 'A loja não pôde atender este pedido.' },
  cancelado: { label: 'Cancelado', tone: 'warn', hint: 'Pedido cancelado.' },
};

export const ESTADOS_FINAIS = new Set(['entregue', 'recusado', 'cancelado']);
export const ETAPAS = ['recebido', 'aceito', 'em_preparo', 'pronto', 'entregue'];

/*
  Nomes que a loja deu aos estados (Configuração de Operação do PDV, ex.: "No forno"), vindos da vitrine. Só troca o rótulo: o tom e a dica
  continuam os de fábrica. Sem nomes (loja ou servidor antigo), vale o de fábrica.
*/
let nomesDaLoja = null;
export function definirNomesEstados(nomes) {
  nomesDaLoja = nomes && typeof nomes === 'object' ? nomes : null;
}

export const estadoInfo = (estado, nomeDoPedido = null) => {
  const base = ESTADOS[estado] ?? { label: estado || 'Em andamento', tone: 'info', hint: '' };
  const nome = nomeDoPedido || nomesDaLoja?.[estado];
  return nome ? { ...base, label: nome } : base;
};

export const PAGAMENTOS = {
  na_entrega: 'Pagar na entrega',
  na_retirada: 'Pagar na retirada',
  fiado: 'Fiado (sujeito à autorização da loja)',
};

export const TABELAS = { varejo: 'Varejo', atacado: 'Atacado', revenda: 'Revenda' };

export const FAIXAS_PADRAO = ['Manhã (8h às 12h)', 'Tarde (12h às 18h)', 'Fim da tarde (18h às 20h)'];

/** Horários da loja: aceita lista de textos ou mapa dia → texto; devolve linhas para exibir. */
export function horariosEmLinhas(horarios) {
  if (!horarios) return [];
  if (typeof horarios === 'string') return [horarios];
  if (Array.isArray(horarios)) {
    return horarios
      .map((h) => (typeof h === 'string' ? h : h && typeof h === 'object' ? [h.dia, h.texto ?? [h.abre, h.fecha].filter(Boolean).join(' às ')].filter(Boolean).join(': ') : ''))
      .filter(Boolean);
  }
  if (typeof horarios === 'object') {
    /* Formato que a API manda: { dom: [{ abre, fecha }], seg: [...] }; dia com lista vazia = fechado. */
    const porDia = DIAS_API.filter(([k]) => Array.isArray(horarios[k]));
    if (porDia.length) {
      return porDia.map(([k, nome]) => {
        const faixas = horarios[k]
          .filter((f) => f && typeof f.abre === 'string' && typeof f.fecha === 'string')
          .map((f) => `${f.abre} às ${f.fecha}`);
        return `${nome}: ${faixas.length ? faixas.join(' e ') : 'fechado'}`;
      });
    }
    return Object.entries(horarios)
      .filter(([k, v]) => k !== 'faixas' && typeof v === 'string')
      .map(([dia, texto]) => `${dia}: ${texto}`);
  }
  return [];
}

const DIAS_API = [
  ['seg', 'Segunda'],
  ['ter', 'Terça'],
  ['qua', 'Quarta'],
  ['qui', 'Quinta'],
  ['sex', 'Sexta'],
  ['sab', 'Sábado'],
  ['dom', 'Domingo'],
];

const DIAS_SEMANA = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];

/** "amanhã às 08:00", "segunda às 08:00"... a partir de `yyyy-MM-ddTHH:mm` (Brasília), comparando com o dia de hoje em Brasília. */
export function aberturaEmTexto(iso, nowMs = Date.now()) {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(iso ?? '');
  if (!m) return null;
  const alvo = Date.UTC(+m[1], +m[2] - 1, +m[3]);
  const hoje = Date.parse(new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(nowMs));
  const dias = Math.round((alvo - hoje) / 86400000);
  const hora = `${m[4]}:${m[5]}`;
  if (dias <= 0) return `hoje às ${hora}`;
  if (dias === 1) return `amanhã às ${hora}`;
  if (dias < 7) return `${DIAS_SEMANA[new Date(alvo).getUTCDay()]} às ${hora}`;
  return `${m[3]}/${m[2]} às ${hora}`;
}

/** Selo da loja: `null` se a API não informou; senão `{ aberto, texto }` (fechada nunca é erro, só informação). */
export function statusDaLoja(loja, nowMs = Date.now()) {
  if (!loja || typeof loja.abertoAgora !== 'boolean') return null;
  if (loja.abertoAgora) return { aberto: true, texto: 'Aberto agora' };
  const quando = aberturaEmTexto(loja.proximaAbertura, nowMs);
  return { aberto: false, texto: quando ? `Fechado agora · abre ${quando}` : 'Fechado agora' };
}

/** O selo em frase curta, para a tela: "Fechado agora. Abre amanhã às 08:00". */
export const fraseDoStatus = (status) => (status ? status.texto.replace(' · abre ', '. Abre ') : '');

/** Cliente pode cancelar? Prazo 0 = a loja não permite; senão vale o que a API disse (`podeCancelar`) ou a conta do prazo. */
export function podeCancelarPedido(pedido, prazoMin, nowMs = Date.now()) {
  if (!pedido || pedido.estado !== 'recebido' || prazoMin === 0) return false;
  if (typeof pedido.podeCancelar === 'boolean') return pedido.podeCancelar;
  if (pedido.cancelavelAte) return nowMs <= Date.parse(pedido.cancelavelAte);
  if (prazoMin && pedido.criadoEm) return nowMs - Date.parse(pedido.criadoEm) <= prazoMin * 60000;
  return true;
}

export function faixasDaLoja(horarios) {
  const faixas = horarios && !Array.isArray(horarios) && Array.isArray(horarios.faixas) ? horarios.faixas : null;
  const lista = (faixas ?? []).filter((f) => typeof f === 'string' && f.trim()).map((f) => f.trim().slice(0, 40));
  return lista.length ? lista : FAIXAS_PADRAO;
}

/** Quantidade no passo do múltiplo, sem sobra de ponto flutuante. */
export function snapQty(value, multiplo = 1) {
  const step = multiplo > 0 ? multiplo : 1;
  const n = Math.round(value / step);
  return Math.round(n * step * 1000) / 1000;
}

/* ------------------------------------------------------------ venda por peso */

/** Produto vendido por quilo: a balança da loja decide o peso final, então quantidade e valor são estimados. */
export const vendidoPorPeso = (unidade) => (unidade ?? '').trim().toLowerCase() === 'kg';

/** Peso como se fala no balcão: 0,5 → "500 g"; 1,5 → "1,5 kg". */
export const pesoTexto = (kg) => (kg > 0 && kg < 1 ? `${qty(Math.round(kg * 1000))} g` : `${qty(kg)} kg`);

/** Quantidade numa linha de pedido: "500 g" no que é por peso, "3×" no resto. */
export const quantidadeTexto = (value, unidade) => (vendidoPorPeso(unidade) ? pesoTexto(value) : `${qty(value)}×`);

/** Pesos de um toque (kg) que cabem no passo de venda do produto. */
export function pesosRapidos(multiplo = 1) {
  const step = multiplo > 0 ? multiplo : 1;
  return [0.25, 0.3, 0.5, 1, 1.5, 2].filter((kg) => Math.abs(snapQty(kg, step) - kg) < 0.0005).slice(0, 4);
}

/** Quanto dá para levar com um valor em reais, no passo do produto e sem passar do valor; 0 = o valor não paga nem um passo. */
export function pesoPorValor(valor, preco, multiplo = 1) {
  if (!(valor > 0) || !(preco > 0)) return 0;
  const step = multiplo > 0 ? multiplo : 1;
  const passos = Math.floor(valor / (preco * step) + 1e-6);
  return snapQty(passos * step, step);
}

const PEDIDO_POR_VALOR = /^Quero R\$\s?[\d.,]+ deste item\.\s*/;

/** A observação do item com (ou sem, se `valor` for nulo) o aviso de quanto o cliente quer gastar. */
export function observacaoPorValor(obs, valor) {
  const resto = (obs ?? '').replace(PEDIDO_POR_VALOR, '');
  return valor > 0 ? `Quero ${brl(valor).replace(/\u00a0/g, ' ')} deste item. ${resto}`.trimEnd() : resto;
}

const PREPARO = /(^|\. )Preparo: [^.]*\.\s*/;

/** O jeito de preparar já escolhido (um dos que a loja oferece), lido da observação do item; nulo = nenhum. */
export const preparoDaObservacao = (obs, preparos) => (preparos ?? []).find((p) => (obs ?? '').includes(`Preparo: ${p}.`)) ?? null;

/** A observação do item com (ou sem, se `preparo` for nulo) o jeito de preparar. Fica depois do "Quero R$ 30" e antes do que o cliente escreveu. */
export function observacaoComPreparo(obs, preparo) {
  const valor = (obs ?? '').match(PEDIDO_POR_VALOR)?.[0].trim() ?? '';
  const resto = (obs ?? '').replace(PEDIDO_POR_VALOR, '').replace(PREPARO, '$1').trim();
  return [valor, preparo ? `Preparo: ${preparo}.` : '', resto].filter(Boolean).join(' ');
}

/**
 * O que a balança mudou no pedido: `estimado` = ainda há item por quilo sem pesar; `total` = o conferido (nulo se nada foi pesado);
 * `diferenca` = conferido menos o combinado; `subiu` = passou o bastante (mais de 10% do que era por quilo e mais de R$ 1) para o cliente falar com a loja.
 */
export function pesagemDoPedido(pedido) {
  const porPeso = pedido.itens.filter((i) => vendidoPorPeso(i.unidade) && !i.escolhas?.length);
  const total = pedido.totalPesado ?? null;
  const diferenca = total === null ? 0 : Math.round((total - pedido.total) * 100) / 100;
  const previsto = porPeso.filter((i) => i.pesoReal > 0).reduce((s, i) => s + i.quantidade * i.precoUnitario, 0);
  return { estimado: porPeso.some((i) => !(i.pesoReal > 0)), total, diferenca, subiu: diferenca > 1 && diferenca > previsto * 0.1 };
}

/* ------------------------------------------------------------ busca no cardápio */

/** Busca sem acento e em qualquer ordem: "cola 2" acha "Refrigerante cola 2 L". O que tem as palavras no nome vem primeiro. */
export function buscarProdutos(produtos, termo) {
  const palavras = semAcento(termo).split(/\s+/).filter(Boolean);
  if (!palavras.length) return produtos;
  const noNome = [];
  const noResto = [];
  for (const p of produtos) {
    const nome = semAcento(p.nome);
    if (palavras.every((w) => nome.includes(w))) noNome.push(p);
    else {
      const tudo = `${nome} ${semAcento(p.descricao)} ${semAcento(p.categoria)}`;
      if (palavras.every((w) => tudo.includes(w))) noResto.push(p);
    }
  }
  return [...noNome, ...noResto];
}

/** Agrupa por categoria na ordem em que aparecem. Sem pelo menos duas categorias, devolve um grupo só, sem título. */
export function agruparPorCategoria(itens) {
  const grupos = new Map();
  for (const item of itens) {
    const nome = (item.categoria ?? '').trim();
    if (!grupos.has(nome)) grupos.set(nome, []);
    grupos.get(nome).push(item);
  }
  if ([...grupos.keys()].filter(Boolean).length < 2) return itens.length ? [['', itens]] : [];
  const lista = [...grupos.entries()].filter(([nome]) => nome);
  return grupos.has('') ? [...lista, ['Outros', grupos.get('')]] : lista;
}

export const isoToday = (offsetDays = 0) => {
  const d = new Date(Date.now() + offsetDays * 86400000);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

/* ------------------------------------------------------------ agenda */

const TZ_BR = 'America/Sao_Paulo';

/** Hoje em Brasília, `yyyy-MM-dd`. */
export const hojeBrasilia = (nowMs = Date.now()) => new Intl.DateTimeFormat('en-CA', { timeZone: TZ_BR }).format(nowMs);

/** `yyyy-MM-dd` + n dias (aritmética de calendário, sem fuso). */
export function somaDias(dia, n) {
  const d = new Date(`${dia}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** Início do atendimento (com fuso ou já em Brasília) → `{ dia, hora, ms }` em Brasília. */
export function partesBrasilia(inicio) {
  if (typeof inicio !== 'string') return null;
  let ms;
  if (/(?:Z|[+-]\d{2}:\d{2})$/.test(inicio)) ms = Date.parse(inicio);
  else {
    const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(inicio);
    ms = m ? Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4] + 3, +m[5]) : NaN;
  }
  if (!Number.isFinite(ms)) return null;
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', { timeZone: TZ_BR, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
      .formatToParts(ms)
      .map((x) => [x.type, x.value])
  );
  return { dia: `${p.year}-${p.month}-${p.day}`, hora: `${p.hour}:${p.minute}`, ms };
}

/** `2026-11-20` → "sexta-feira, 20 de novembro". */
export const diaExtenso = (dia) =>
  dia ? new Date(`${dia}T12:00:00Z`).toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }) : '';

/** `2026-11-20` → { sem: 'sex', num: '20', mes: 'nov' } (para os botões de dia). */
export function diaCurto(dia) {
  const d = new Date(`${dia}T12:00:00Z`);
  const f = (opt) => d.toLocaleDateString('pt-BR', { ...opt, timeZone: 'UTC' }).replace('.', '');
  return { sem: f({ weekday: 'short' }), num: f({ day: 'numeric' }), mes: f({ month: 'short' }) };
}

/** "sexta-feira, 20 de novembro às 09:00". */
export function quandoEmTexto(inicio) {
  const p = partesBrasilia(inicio);
  return p ? `${diaExtenso(p.dia)} às ${p.hora}` : '';
}

/** "qua, 23 de dez às 09:00", para onde o texto inteiro não cabe. */
export function quandoCurto(inicio) {
  const p = partesBrasilia(inicio);
  if (!p) return '';
  const c = diaCurto(p.dia);
  return `${c.sem}, ${c.num} de ${c.mes} às ${p.hora}`;
}

/** 7 → "7 vagas", 1 → "1 vaga", 0 → "sem vaga". */
export const vagasEmTexto = (n) => (n === 0 ? 'sem vaga' : n === 1 ? '1 vaga' : `${n} vagas`);

/** 45 → "45 min", 90 → "1 h 30 min", 120 → "2 h". */
export function duracaoEmTexto(min) {
  if (!Number.isFinite(min) || min <= 0) return '';
  const h = Math.floor(min / 60);
  const m = Math.round(min % 60);
  return h ? (m ? `${h} h ${m} min` : `${h} h`) : `${m} min`;
}

export const periodoDoHorario = (hora) => {
  const h = Number(hora.slice(0, 2));
  return h < 12 ? 'Manhã' : h < 18 ? 'Tarde' : 'Noite';
};

export const ESTADOS_AGENDAMENTO = {
  solicitado: { label: 'Aguardando a loja', tone: 'info', hint: 'O horário está reservado para você. A loja confirma em breve.' },
  confirmado: { label: 'Confirmado', tone: 'ok', hint: 'A loja confirmou o seu horário.' },
  recusado: { label: 'Recusado', tone: 'danger', hint: 'A loja não pôde confirmar este horário. Escolha outro.' },
  cancelado_cliente: { label: 'Cancelado por você', tone: 'warn', hint: 'Você cancelou este agendamento.' },
  cancelado_loja: { label: 'Cancelado pela loja', tone: 'warn', hint: 'A loja cancelou este agendamento. Escolha outro horário.' },
  remarcado: { label: 'Remarcado pela loja', tone: 'info', hint: 'A loja alterou o horário. Confira a nova data.' },
  concluido: { label: 'Concluído', tone: 'ok', hint: 'Atendimento realizado.' },
  nao_compareceu: { label: 'Não compareceu', tone: 'warn', hint: 'O atendimento não aconteceu.' },
};
export const estadoAgendamento = (estado) => ESTADOS_AGENDAMENTO[estado] ?? { label: estado || 'Em andamento', tone: 'info', hint: '' };
export const AGENDAMENTO_ATIVO = new Set(['solicitado', 'confirmado', 'remarcado']);

const semAcento = (t) => String(t ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

export const ehPetShop = (agenda) => semAcento(agenda?.preset).includes('pet');

const textoIgual = (a, b) => semAcento(String(a ?? '').trim()) === semAcento(String(b ?? '').trim());
/** O mesmo pet: nome e espécie iguais (a raça e o porte podem ter sido corrigidos depois). */
export const mesmoPet = (a, b) => Boolean(a?.nome?.trim()) && textoIgual(a.nome, b?.nome) && textoIgual(a.especie, b?.especie);

/** Pets que a pessoa já trouxe, do agendamento mais novo para o mais antigo, com os dados da última vez. */
export function petsDosAgendamentos(agendamentos, max = 6) {
  const pets = [];
  const ordem = [...(agendamentos ?? [])].sort((a, b) => String(b.criadoEm ?? b.inicio ?? '').localeCompare(String(a.criadoEm ?? a.inicio ?? '')));
  for (const { pet } of ordem) {
    if (!pet?.nome?.trim() || pets.some((p) => mesmoPet(p, pet))) continue;
    pets.push({ nome: pet.nome.trim(), especie: pet.especie || 'Outro', raca: pet.raca ?? '', porte: pet.porte ?? '' });
  }
  return pets.slice(0, max);
}

/** Rótulos por preset (o que a loja publicou vence o padrão). */
export function rotulosDaAgenda(agenda) {
  const preset = semAcento(agenda?.preset);
  const base = preset.includes('barb')
    ? { profissional: 'Barbeiro', profissionais: 'Barbeiros', artigo: 'o', qualquer: 'Qualquer barbeiro' }
    : preset.includes('pet')
      ? { profissional: 'Tosador', profissionais: 'Tosadores', artigo: 'o', qualquer: 'Qualquer tosador' }
      : { profissional: 'Profissional', profissionais: 'Profissionais', artigo: 'o', qualquer: 'Qualquer profissional' };
  const r = agenda?.rotulos ?? {};
  const profissional = r.profissional || base.profissional;
  return {
    ...base,
    profissional,
    profissionais: r.profissionais || (r.profissional ? `${profissional}s` : base.profissionais),
    qualquer: r.qualquer || (r.profissional ? `Qualquer ${profissional.toLowerCase()}` : base.qualquer),
    agendar: r.agendar || 'Agendar horário',
  };
}

/**
 * Por que o dia não tem horário livre, com o que dá para fazer. Os códigos vêm da API; dia fechado e dia
 * lotado chegam com o mesmo (`sem_horarios`), então o texto não afirma qual dos dois é.
 */
export function motivoSemHorario(motivo, { regras, rotulos, profissionalNome, ultimoDia } = {}) {
  const papel = (rotulos?.profissional ?? 'Profissional').toLowerCase();
  if (motivo === 'antecedencia_minima') {
    const prazo = duracaoEmTexto(regras?.antecedenciaMinMin);
    return {
      titulo: 'Não dá mais tempo de marcar neste dia',
      texto: prazo ? `A loja pede pelo menos ${prazo} de antecedência. Escolha outro dia.` : 'Escolha outro dia.',
    };
  }
  if (motivo === 'antecedencia_maxima') {
    return {
      titulo: 'A agenda deste dia ainda não abriu',
      texto: ultimoDia ? `Por enquanto dá para marcar até ${diaExtenso(ultimoDia)}.` : 'Escolha um dia mais próximo.',
    };
  }
  if (motivo === 'profissional_nao_atende') {
    return {
      titulo: profissionalNome ? `${profissionalNome} não faz este atendimento` : 'Ninguém atende estes serviços juntos',
      texto: profissionalNome ? `Escolha outro ${papel} para ver os horários.` : 'Marque os serviços em horários separados.',
    };
  }
  return {
    titulo: profissionalNome ? `${profissionalNome} não tem horário livre neste dia` : 'Nenhum horário livre neste dia',
    texto: profissionalNome ? `Veja outro dia ou outro ${papel}.` : 'A loja pode estar fechada ou com a agenda cheia. Veja outro dia.',
  };
}

/** Preço e duração de um serviço conforme o porte (quando a loja diferencia). */
export function servicoPorPorte(servico, porte) {
  const doPorte = servico.exigePorte && porte ? servico.porte?.[porte] : null;
  return { duracao: doPorte?.duracao ?? servico.duracao, preco: doPorte?.preco ?? servico.preco };
}

/** "a partir de" quando o preço varia com o porte e o porte ainda não foi escolhido. */
export function precoMinimoServico(servico) {
  const precos = Object.values(servico.porte ?? {}).map((p) => p?.preco).filter(Number.isFinite);
  return servico.exigePorte && precos.length ? Math.min(...precos) : servico.preco;
}

/** Dá para cancelar ou remarcar? `podeCancelar` da API vence; senão vale o prazo da loja antes do início. */
export function podeAlterarAgendamento(ag, prazoMin, nowMs = Date.now()) {
  if (!ag || !AGENDAMENTO_ATIVO.has(ag.estado)) return false; // solicitado, confirmado e remarcado seguram o horário (a API aceita cancelar e remarcar)
  if (typeof ag.podeCancelar === 'boolean') return ag.podeCancelar;
  const inicio = partesBrasilia(ag.inicio)?.ms;
  if (!Number.isFinite(inicio)) return false;
  return inicio - nowMs >= (prazoMin ?? 0) * 60000;
}

/**
 * "Pedir de novo": produtos dos pedidos anteriores (os mais recentes primeiro, sem repetir),
 * só os que ainda estão no catálogo e disponíveis.
 */
export function produtosParaPedirDeNovo(pedidos, produtos, max = 10) {
  if (!Array.isArray(pedidos) || !Array.isArray(produtos)) return [];
  const porId = new Map(produtos.map((p) => [p.id, p]));
  const ordenados = [...pedidos].sort((a, b) => String(b.criadoEm ?? '').localeCompare(String(a.criadoEm ?? '')));
  const vistos = new Set();
  const lista = [];
  for (const pedido of ordenados) {
    for (const item of pedido?.itens ?? []) {
      const produto = porId.get(item?.produtoId);
      if (!produto || !produto.disponivel || vistos.has(produto.id)) continue;
      vistos.add(produto.id);
      lista.push(produto);
      if (lista.length >= max) return lista;
    }
  }
  return lista;
}

/** Faixa de mais vendidos: os disponíveis com posição no campo pedido, na ordem da posição. */
export function produtosMaisVendidos(produtos, campo = 'maisVendido') {
  if (!Array.isArray(produtos)) return [];
  return produtos
    .filter((p) => p?.disponivel && Number.isInteger(p[campo]))
    .sort((a, b) => a[campo] - b[campo]);
}

/**
 * Quantidade digitada: com vírgula é o jeito brasileiro ("1.234,5"); sem vírgula, o ponto é decimal quando o produto vende fração
 * (teclado do celular que só tem "." : "1.5" kg é 1,5 e não 15) e separador de milhar quando vende inteiro ("1.200" un).
 */
export function parseQtd(text, step = 1) {
  const t = String(text ?? '').trim();
  if (t.includes(',')) return Number(t.replace(/\./g, '').replace(',', '.'));
  return Number(step < 1 ? t : t.replace(/\./g, ''));
}


/* ------------------------------------------------------------ portal v2 */

/** Formas de pagamento (contrato v2): paga na entrega ou na retirada; nada é cobrado online. */
export const FORMAS = {
  pix: { label: 'Pix', hint: 'Na entrega ou na retirada', icon: 'pix' },
  cartao: { label: 'Cartão', hint: 'Crédito ou débito na maquininha', icon: 'card' },
  dinheiro: { label: 'Dinheiro', hint: 'Diga se precisa de troco', icon: 'cash' },
};

/** 3.7 → "3,7 km". */
export const kmTexto = (km) => (Number.isFinite(km) ? `${km.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} km` : '');

/**
 * Endereço em uma linha para mostrar, no mesmo formato enviado à loja:
 * "Rua das Flores, 120 - apto 3, Centro, São Paulo - SP, 01001-000". Texto (endereço antigo ou da API) sai como veio.
 */
export const enderecoEmLinha = (e) => comporEndereco(e);

/** Endereço com o mínimo para entrega (rua, número, bairro e cidade). */
export const enderecoCompleto = (e) => Boolean(e && e.rua?.trim() && e.numero?.trim() && e.bairro?.trim() && e.cidade?.trim());

/** Chave de comparação de dois endereços (para não repetir na lista). */
export const chaveEndereco = (e) =>
  [e?.rua, e?.numero, e?.complemento, e?.bairro, e?.cidade].map((x) => String(x ?? '').trim().toLowerCase()).join('|');

/** Rótulo de uma etapa na linha do tempo: o "pronto" de entrega é "Saiu para entrega" (se a loja não deu outro nome). */
export function rotuloEtapa(etapa, tipo) {
  if (etapa === 'pronto' && !nomesDaLoja?.pronto) return tipo === 'entrega' ? 'Saiu para entrega' : 'Pronto para retirar';
  return estadoInfo(etapa).label;
}

/** Telefone digitado → só números com DDD (10 ou 11 dígitos) ou null. */
export function telefoneValido(text) {
  const d = String(text ?? '').replace(/\D/g, '').replace(/^55(?=\d{10,11}$)/, '');
  return d.length === 10 || d.length === 11 ? d : null;
}

/** "(11) 98888-7777" enquanto digita. */
export function mascaraTelefone(text) {
  const d = String(text ?? '').replace(/\D/g, '').slice(0, 11);
  if (d.length <= 2) return d ? `(${d}` : '';
  if (d.length <= 6) return `(${d.slice(0, 2)}) ${d.slice(2)}`;
  if (d.length <= 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
}

/** "100", "100,50", "R$ 100" → 100.5; vazio → null; inválido → NaN. */
export function parseDinheiro(text) {
  const t = String(text ?? '').replace(/[R$\s]/g, '');
  if (!t) return null;
  const n = Number(t.includes(',') ? t.replace(/\./g, '').replace(',', '.') : t);
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : NaN;
}

/* ------------------------------------------------------------- cadastro */

/**
 * Corpo de POST /api/portal/:slug/register. `address` leva sempre as sete partes (cep, rua, numero,
 * complemento, bairro, cidade, uf), as mesmas chaves que o servidor já lia; ele limpa e repassa à
 * API como `endereco`.
 */
export function corpoCadastro(form, endereco) {
  const revenda = form.type === 'revenda';
  return {
    type: form.type,
    name: form.name,
    email: form.email.trim(),
    phone: form.phone,
    password: form.password,
    ...(revenda ? { business: form.business } : {}),
    ...(form.document?.trim() ? { document: form.document } : {}),
    address: partesDoEndereco(endereco),
    acceptPrivacy: form.accept === true,
  };
}

/** Endereço do cadastro: estabelecimento sempre completa; cliente pode deixar em branco, mas não pela metade. */
export const errosEnderecoCadastro = (endereco, revenda) => (revenda || enderecoIniciado(endereco) ? errosEndereco(endereco) : {});
