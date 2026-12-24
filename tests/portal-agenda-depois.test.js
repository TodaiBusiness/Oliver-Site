/* Depois de marcar: calendário, conversa com a loja, promessa do lembrete, motivos do dia vazio e rascunho das escolhas. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { arquivoIcs, eventoDoAgendamento, linkGoogleAgenda, linkWhatsAppDaLoja } from '../src/pages/portal/agendaCalendario.js';
import { apagarRascunho, guardarRascunho, lerRascunho } from '../src/pages/portal/agendaRascunho.js';
import { mesmoPet, motivoSemHorario, petsDosAgendamentos, quandoCurto, rotulosDaAgenda } from '../src/pages/portal/format.js';
import { horaDoLembrete } from '../shared/agendaLembrete.js';

const AG = {
  id: 'ag-1', referencia: 'AG-W0001', estado: 'solicitado', inicio: '2026-11-20T09:30:00-03:00', profissionalNome: 'Rafa',
  servicos: [{ nome: 'Corte', duracao: 30 }, { nome: 'Barba; navalha, toalha quente e um nome bem comprido de propósito', duracao: 20 }],
};

test('calendário: horário em UTC, duração somada, texto escapado e linhas de até 75 bytes', () => {
  const ev = eventoDoAgendamento(AG, { loja: 'Barbearia Navalha', url: 'https://todai.exemplo/l/x/agendamentos/ag-1' });
  const ics = arquivoIcs(ev, Date.parse('2026-11-01T12:00:00Z'));
  assert.ok(ics.includes('DTSTART:20261120T123000Z') && ics.includes('DTEND:20261120T132000Z') && ics.includes('DTSTAMP:20261101T120000Z'));
  assert.ok(ics.endsWith('END:VCALENDAR\r\n') && !/[^\r]\n/.test(ics));
  for (const l of ics.split('\r\n')) assert.ok(new TextEncoder().encode(l).length <= 75, l);
  const inteiro = ics.replace(/\r\n /g, '');
  assert.ok(inteiro.includes('SUMMARY:Corte + Barba\\; navalha\\, toalha'));
  assert.ok(inteiro.includes('Aguardando a loja confirmar.\\nCom Rafa.\\nPara ver'));
  const g = new URL(linkGoogleAgenda(ev));
  assert.equal(g.searchParams.get('dates'), '20261120T123000Z/20261120T132000Z');
  assert.equal(eventoDoAgendamento({ ...AG, inicio: 'lixo' }, { loja: 'x', url: 'y' }), null);
});

test('pets de quem volta: sem repetir, do mais novo para o mais antigo e com os dados da última vez', () => {
  const ag = (criadoEm, pet) => ({ criadoEm, pet });
  const pets = petsDosAgendamentos([
    ag('2026-10-01', { nome: 'Rex', especie: 'Cão', raca: '', porte: 'P' }),
    ag('2026-12-01', { nome: ' réx ', especie: 'Cão', raca: 'Poodle', porte: 'M' }),
    ag('2026-11-01', { nome: 'Mia', especie: 'Gato', raca: null, porte: null }),
    ag('2026-11-02', null),
    ag('2026-11-03', { nome: '  ', especie: 'Cão' }),
  ]);
  assert.deepEqual(pets, [
    { nome: 'réx', especie: 'Cão', raca: 'Poodle', porte: 'M' },
    { nome: 'Mia', especie: 'Gato', raca: '', porte: '' },
  ]);
  assert.deepEqual(petsDosAgendamentos(undefined), []);
  assert.equal(mesmoPet({ nome: '', especie: 'Cão' }, { nome: '', especie: 'Cão' }), false);
});

test('WhatsApp da loja: só com número publicado, com o 55 na frente e a mensagem pronta', () => {
  assert.equal(linkWhatsAppDaLoja(null, AG), null);
  const u = new URL(linkWhatsAppDaLoja('11988880000', AG));
  assert.equal(u.pathname, '/5511988880000');
  assert.match(u.searchParams.get('text'), /AG-W0001: Corte \+ .* 20 de novembro às 09:30\.$/);
  assert.ok(linkWhatsAppDaLoja('5511988880000', AG).startsWith('https://wa.me/5511988880000?'));
});

test('lembrete: um dia antes, só se ainda houver folga', () => {
  const inicio = Date.parse('2026-11-20T09:30:00-03:00');
  assert.equal(horaDoLembrete(inicio, inicio - 72 * 3600000), inicio - 24 * 3600000);
  assert.equal(horaDoLembrete(inicio, inicio - 26 * 3600000), null);
  assert.equal(horaDoLembrete(NaN), null);
});

test('dia sem horário diz o motivo certo (códigos da API) e o que fazer', () => {
  const rotulos = rotulosDaAgenda({ preset: 'Barbearia' });
  const regras = { antecedenciaMinMin: 120 };
  assert.match(motivoSemHorario('antecedencia_minima', { regras, rotulos }).texto, /2 h de antecedência/);
  assert.match(motivoSemHorario('antecedencia_maxima', { rotulos, ultimoDia: '2026-12-20' }).texto, /até domingo, 20 de dezembro/);
  assert.match(motivoSemHorario('profissional_nao_atende', { rotulos, profissionalNome: 'Dani' }).texto, /outro barbeiro/);
  assert.match(motivoSemHorario('sem_horarios', { rotulos }).texto, /fechada ou com a agenda cheia/);
  assert.match(motivoSemHorario('sem_horarios', { rotulos, profissionalNome: 'Dani' }).titulo, /^Dani não tem horário livre/);
  assert.equal(motivoSemHorario('codigo_novo', {}).titulo, 'Nenhum horário livre neste dia');
  assert.equal(quandoCurto('2026-11-20T09:30:00-03:00'), 'sex, 20 de nov às 09:30');
});

test('rascunho das escolhas: volta depois do login, vence em meia hora e ignora serviço que saiu', () => {
  const guardado = new Map();
  globalThis.sessionStorage = { getItem: (k) => guardado.get(k) ?? null, setItem: (k, v) => guardado.set(k, v), removeItem: (k) => guardado.delete(k) };
  try {
    const agenda = { servicos: [{ id: 's1' }], profissionais: [{ id: 'p1' }] };
    const slot = { inicio: AG.inicio, profissionalId: 'p1' };
    guardarRascunho('loja', { servicos: ['s1'], slot, profissionalId: 'p1', data: '2026-11-20', porte: '', pet: { nome: 'Rex' }, observacao: 'oi' }, 1000);
    const r = lerRascunho('loja', agenda, 2000);
    assert.deepEqual([r.servicos, r.slot, r.profissionalId, r.data, r.pet.nome, r.observacao], [['s1'], slot, 'p1', '2026-11-20', 'Rex', 'oi']);
    assert.equal(lerRascunho('outra', agenda, 2000), null);
    assert.equal(lerRascunho('loja', agenda, 1000 + 31 * 60000), null);
    assert.equal(lerRascunho('loja', { servicos: [], profissionais: [] }, 2000), null);
    apagarRascunho('loja');
    assert.equal(lerRascunho('loja', agenda, 2000), null);
  } finally {
    delete globalThis.sessionStorage;
  }
});
