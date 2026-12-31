import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { usePortal } from './PortalContext.jsx';
import PassoDados, { PetsSalvos, PortePicker, validaDados } from './PortalBookingDados.jsx';
import { SERVICOS_MAX, VAGAS_DIAS_MAX } from '../../../shared/agendaLimites.js';
import { apagarRascunho, guardarRascunho, lerRascunho } from './agendaRascunho.js';
import { EmptyState, Field, Notice, PIcon, PageTitle, Spinner, useLoad } from './ui.jsx';
import {
  agruparPorCategoria,
  brl,
  diaCurto,
  diaExtenso,
  duracaoEmTexto,
  ehPetShop,
  hojeBrasilia,
  motivoSemHorario,
  partesBrasilia,
  periodoDoHorario,
  precoMinimoServico,
  quandoCurto,
  rotulosDaAgenda,
  petsDosAgendamentos,
  servicoPorPorte,
  somaDias,
  vagasEmTexto,
} from './format.js';

const newKey = () =>
  globalThis.crypto?.randomUUID?.().replace(/-/g, '') ?? `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 12)}`;

/* A contagem de vagas é um extra: sem ela (API antiga, falha), a tela de horários funciona igual, só sem os números. */
const SEM_CONTAGEM = { status: 'error', dias: {}, primeiro: null };

/** Abas "Novo agendamento" e "Meus agendamentos", comuns às duas telas. */
export function AgendaTabs({ atual }) {
  const { path } = usePortal();
  const tabs = [
    ['agendar', 'Novo agendamento'],
    ['agendamentos', 'Meus agendamentos'],
  ];
  return (
    <nav className="p-tabs" aria-label="Agenda">
      {tabs.map(([to, label]) => (
        <Link key={to} to={path(to)} className="p-tab" aria-current={atual === to ? 'page' : undefined}>
          {label}
        </Link>
      ))}
    </nav>
  );
}

/** Carrega a agenda publicada; 404 = a loja não oferece agendamento. */
export function useAgenda() {
  const { api } = usePortal();
  return useLoad(() => api.agenda().then((r) => r.agenda), [api]);
}

export function AgendaIndisponivel({ state, reload }) {
  const { path } = usePortal();
  const naoTem = state.error?.status === 404;
  return (
    <EmptyState
      icon={naoTem ? 'calendar' : 'alert'}
      title={naoTem ? 'Esta loja não recebe agendamentos pelo portal' : 'Não foi possível abrir a agenda'}
      action={
        naoTem ? (
          <Link className="p-btn p-btn--primary" to={path('')}>
            Voltar para o início
          </Link>
        ) : (
          <button type="button" className="p-btn p-btn--primary" onClick={() => reload()}>
            Tentar de novo
          </button>
        )
      }
    >
      {naoTem ? 'Para marcar um horário, fale diretamente com a loja.' : state.error?.message}
    </EmptyState>
  );
}

/* ======================================================= escolha de horário */

const escolhaDe = ({ inicio, profissionalId, profissionalNome, duracaoMin, total }) => ({ inicio, profissionalId, profissionalNome, duracaoMin, total });

/**
 * Dia + horários livres. Os horários vêm prontos da API (jornada, pausas, folgas, ocupação):
 * aqui só se escolhe. Mostrados em hora de Brasília, em botões por período.
 * `onPrimeiro(horario, dia)`: com ele, o primeiro horário livre vem pronto para tocar, acima dos dias.
 */
export function SlotPicker({ servicoIds, profissionalId, porte, regras, data, onData, value, onChange, onPrimeiro, reloadToken = 0, rotulos, profissionalNome, onQualquer, notice }) {
  const { api } = usePortal();
  const hoje = hojeBrasilia();
  const maxDias = Number.isFinite(regras?.antecedenciaMaxDias) && regras.antecedenciaMaxDias > 0 ? regras.antecedenciaMaxDias : 60;
  const minDia = hoje;
  const maxDia = somaDias(hoje, maxDias);
  const dias = useMemo(() => Array.from({ length: Math.min(VAGAS_DIAS_MAX, maxDias + 1) }, (_, i) => somaDias(hoje, i)), [hoje, maxDias]);
  const [state, setState] = useState({ status: 'loading', slots: [], motivo: null, error: null });
  const [vagas, setVagas] = useState({ ...SEM_CONTAGEM, status: 'loading' });
  const [retry, setRetry] = useState(0);
  const chave = `${servicoIds.join(',')}|${profissionalId ?? ''}|${porte ?? ''}|${data}|${reloadToken}|${retry}`;
  const lastValue = useRef(value);
  lastValue.current = value;

  useEffect(() => {
    let vivo = true;
    setState((s) => ({ ...s, status: 'loading', error: null }));
    api
      .horarios({ servicos: servicoIds, profissionalId, data, porte })
      .then((r) => {
        if (!vivo) return;
        /* Um horário por início (com "qualquer", a API pode mandar o mesmo horário de mais de uma pessoa). */
        const vistos = new Set();
        const slots = r.slots.filter((s) => (vistos.has(s.inicio) ? false : vistos.add(s.inicio)));
        setState({ status: 'ready', dia: data, slots, motivo: r.motivoVazio ?? null, error: null });
        /* Horário escolhido que sumiu da lista (outro cliente levou): limpa a escolha. */
        if (lastValue.current && !slots.some((s) => s.inicio === lastValue.current.inicio)) onChange(null);
      })
      .catch((error) => vivo && setState({ status: 'error', slots: [], motivo: null, error }));
    return () => {
      vivo = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [api, chave]);

  useEffect(() => {
    let vivo = true;
    /* O espaço dos números fica guardado enquanto eles não chegam; depois de uma falha, só volta com a resposta. */
    setVagas((v) => ({ ...SEM_CONTAGEM, status: v.status === 'error' ? 'error' : 'loading' }));
    api
      .vagas({ servicos: servicoIds, profissionalId, de: dias[0], dias: dias.length, porte })
      .then((r) => {
        if (!vivo) return;
        setVagas(r.dias.length ? { status: 'ready', dias: Object.fromEntries(r.dias.map((d) => [d.data, d.vagas])), primeiro: r.primeiro } : SEM_CONTAGEM);
      })
      .catch(() => vivo && setVagas(SEM_CONTAGEM));
    return () => {
      vivo = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [api, dias, servicoIds.join(','), profissionalId, porte, reloadToken, retry]);

  const porPeriodo = useMemo(() => {
    const grupos = new Map();
    for (const slot of state.slots) {
      const hora = partesBrasilia(slot.inicio)?.hora;
      if (!hora) continue;
      const periodo = periodoDoHorario(hora);
      if (!grupos.has(periodo)) grupos.set(periodo, []);
      grupos.get(periodo).push({ ...slot, hora });
    }
    return ['Manhã', 'Tarde', 'Noite'].filter((p) => grupos.has(p)).map((p) => [p, grupos.get(p)]);
  }, [state.slots]);

  const proximoDia = somaDias(data, 1);
  const quantos = state.slots.length;
  /* A contagem pode ter alguns segundos: no dia que está aberto, vale a lista que está na tela. */
  const diaNaTela = state.status === 'ready' ? state.dia : null;
  const contando = vagas.status !== 'error';
  const vagasDe = (dia) => (vagas.status !== 'ready' ? undefined : dia === diaNaTela ? quantos : vagas.dias[dia]);
  const primeiro = vagas.primeiro && partesBrasilia(vagas.primeiro.inicio)?.dia === diaNaTela ? state.slots[0] : vagas.primeiro;
  const escolherPrimeiro = () => {
    onPrimeiro(escolhaDe(primeiro), partesBrasilia(primeiro.inicio).dia);
    /* O botão sai da tela depois do toque: o foco vai para o título dos horários em vez de se perder. */
    document.getElementById('ag-horarios-titulo')?.focus({ preventScroll: true });
  };
  const vazio = motivoSemHorario(state.motivo, { regras, rotulos, profissionalNome: profissionalId ? profissionalNome : null, ultimoDia: maxDia });

  return (
    <div className="p-slotpicker">
      {onPrimeiro && contando ? (
        <div className="pv-primeiro">
          {primeiro && value?.inicio !== primeiro.inicio ? (
            <button type="button" className="pv-primeiro__btn" onClick={escolherPrimeiro}>
              <span>
                <small>Primeiro horário livre</small>
                <strong>
                  {quandoCurto(primeiro.inicio)}
                  {primeiro.profissionalNome ? ` com ${primeiro.profissionalNome}` : ''}
                </strong>
              </span>
              <PIcon name="chevron" />
            </button>
          ) : primeiro ? (
            <p>
              <PIcon name="check" /> Você escolheu o primeiro horário livre.
            </p>
          ) : vagas.status === 'ready' && !vagas.primeiro ? (
            <p>Nenhum horário livre nos próximos {dias.length} dias.</p>
          ) : null}
        </div>
      ) : null}
      <fieldset className="p-fieldset p-fieldset--flat">
        <legend className="p-legend">Escolha o dia</legend>
        <div className="p-days" role="group" aria-label="Próximos dias">
          {dias.map((dia) => {
            const c = diaCurto(dia);
            const n = vagasDe(dia);
            return (
              <button
                key={dia}
                type="button"
                className={`p-day${contando ? ' p-day--vagas' : ''}${n === 0 ? ' p-day--cheio' : ''}`}
                aria-pressed={data === dia}
                onClick={() => onData(dia)}
                aria-label={`${diaExtenso(dia)}${n === undefined ? '' : `, ${vagasEmTexto(n)}`}`}
              >
                <span className="p-day__sem">{dia === hoje ? 'hoje' : c.sem}</span>
                <span className="p-day__num">{c.num}</span>
                <span className="p-day__mes">{c.mes}</span>
                {contando ? <span className="p-day__vagas">{n === undefined ? '\u00a0' : vagasEmTexto(n)}</span> : null}
              </button>
            );
          })}
        </div>
        <Field id="ag-outra-data" label="Outra data" className="pv-outradata">
          <input
            id="ag-outra-data"
            className="p-input p-input--date"
            type="date"
            min={minDia}
            max={maxDia}
            value={data}
            onChange={(e) => e.target.value && e.target.value >= minDia && e.target.value <= maxDia && onData(e.target.value)}
          />
        </Field>
      </fieldset>

      <h3 className="p-h3" id="ag-horarios-titulo" tabIndex={-1}>
        Horários de {diaExtenso(data)}
      </h3>
      <p className="p-muted p-small">Horário de Brasília.</p>
      {notice ? (
        <div className="p-notice p-notice--warn" role="alert">
          <PIcon name="alert" />
          <div className="p-notice__body">{notice}</div>
        </div>
      ) : null}
      <p className="sr-only" role="status" aria-live="polite">
        {state.status === 'ready' ? (quantos ? `${quantos} horários livres em ${diaExtenso(data)}.` : `${vazio.titulo}. ${vazio.texto}`) : ''}
      </p>

      {state.status === 'loading' ? <Spinner label="Buscando horários livres" /> : null}
      {state.status === 'error' ? (
        <EmptyState
          icon="alert"
          title="Não foi possível buscar os horários"
          action={
            <button type="button" className="p-btn p-btn--primary" onClick={() => setRetry((n) => n + 1)}>
              Tentar de novo
            </button>
          }
        >
          {state.error?.message}
        </EmptyState>
      ) : null}
      {state.status === 'ready' && quantos === 0 ? (
        <EmptyState
          icon="calendar"
          title={vazio.titulo}
          action={
            <div className="p-actions pv-vazio__acoes">
              {profissionalId && onQualquer ? (
                <button type="button" className="p-btn p-btn--ghost" onClick={onQualquer}>
                  Ver com {rotulos.qualquer.toLowerCase()}
                </button>
              ) : null}
              {proximoDia <= maxDia && state.motivo !== 'profissional_nao_atende' ? (
                <button type="button" className="p-btn p-btn--ghost" onClick={() => onData(proximoDia)}>
                  Ver {diaExtenso(proximoDia)}
                </button>
              ) : null}
            </div>
          }
        >
          {vazio.texto}
        </EmptyState>
      ) : null}

      {state.status === 'ready' && quantos > 0 ? (
        <div className="p-periods" aria-labelledby="ag-horarios-titulo">
          {porPeriodo.map(([periodo, slots]) => (
            <section key={periodo} className="p-period" aria-label={periodo}>
              <h4 className="p-period__title">{periodo}</h4>
              <div className="p-slots" role="group" aria-label={`Horários da ${periodo.toLowerCase()}`}>
                {slots.map((slot) => (
                  <button
                    key={slot.inicio}
                    type="button"
                    className="p-slot"
                    aria-pressed={value?.inicio === slot.inicio}
                    onClick={() => onChange(escolhaDe(slot))}
                  >
                    {slot.hora}
                  </button>
                ))}
              </div>
            </section>
          ))}
        </div>
      ) : null}
    </div>
  );
}

/* ============================================================ com quem? */

const iniciais = (nome) =>
  nome
    .trim()
    .split(/\s+/)
    .filter((_, i, partes) => i === 0 || i === partes.length - 1)
    .map((p) => p.charAt(0).toUpperCase())
    .join('');

/** A foto de quem atende, ou as iniciais: sem foto, enquanto carrega ou se ela não abrir. */
function FotoDe({ pessoa }) {
  const [falhou, setFalhou] = useState(false);
  return (
    <span className="pv-quem__foto" aria-hidden="true">
      {pessoa.id === 'qualquer' ? <PIcon name="people" size={24} /> : iniciais(pessoa.nome)}
      {pessoa.foto && !falhou ? <img src={pessoa.foto} alt="" width="56" height="56" loading="lazy" onError={() => setFalhou(true)} /> : null}
    </span>
  );
}

/** Quem atende, à vista junto dos horários: "qualquer um" ou uma pessoa (só quem faz tudo que foi escolhido). */
function QuemAtende({ profissionais, value, onChange, rotulos }) {
  if (profissionais.length < 2) {
    return profissionais.length ? (
      <p className="pv-quem__so">
        {profissionais[0].foto ? <FotoDe pessoa={profissionais[0]} /> : null}
        <span>
          Quem atende: <strong>{profissionais[0].nome}</strong>
        </span>
      </p>
    ) : null;
  }
  const opcoes = [{ id: 'qualquer', nome: rotulos.qualquer }, ...profissionais];
  return (
    <fieldset className="p-fieldset p-fieldset--flat">
      <legend className="p-legend">Com quem?</legend>
      <div className="pv-quem">
        {opcoes.map((p) => (
          <label key={p.id} className="pv-quem__op">
            <input type="radio" name="ag-pro" checked={value === p.id} onChange={() => onChange(p.id)} />
            <FotoDe pessoa={p} />
            <span className="pv-quem__nome">{p.nome}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/* ============================================================== serviços */

/** Nome, duração e preço de um serviço (na loja e no passo 1). */
export function ServicoTexto({ servico }) {
  const variavel = servico.exigePorte && servico.porte;
  return (
    <>
      <span className="p-service__body">
        <strong>{servico.nome}</strong>
        {servico.descricao ? <small className="p-service__desc">{servico.descricao}</small> : null}
        <small>{variavel ? 'Duração e preço conforme o porte' : duracaoEmTexto(servico.duracao)}</small>
      </span>
      <span className="p-service__price">
        {variavel ? <small>a partir de </small> : null}
        {brl(precoMinimoServico(servico))}
      </span>
    </>
  );
}

/* ============================================================ fluxo em passos */

export default function PortalBooking() {
  const [state, reload] = useAgenda();
  const { loja } = usePortal();

  if (state.status === 'loading') return <Spinner label="Abrindo a agenda" />;
  if (state.status === 'error' || !state.data) {
    return (
      <div>
        <PageTitle>{loja.data?.pagina?.nomeAgenda ?? 'Agendar'}</PageTitle>
        <AgendaIndisponivel state={state} reload={reload} />
      </div>
    );
  }
  return <BookingFlow agenda={state.data} loja={loja.data} />;
}

const PASSOS = [
  ['servico', 'Serviço'],
  ['horario', 'Horário'],
  ['dados', 'Seus dados'],
];

function BookingFlow({ agenda, loja }) {
  const { slug, api, path, signedIn, isGuest, session, aceitaConvidado, startGuest } = usePortal();
  /* Site sem provedor de e-mail configurado: não pede o e-mail nem promete aviso. */
  const avisaPorEmail = Boolean(loja.avisaPorEmail);
  const navigate = useNavigate();
  const location = useLocation();
  const [params, setParams] = useSearchParams();
  const rot = rotulosDaAgenda(agenda);
  const regras = agenda.regras ?? {};

  /* De volta do login com as escolhas guardadas, ou vindo da loja com um serviço já tocado. */
  const [inicial] = useState(() => {
    const tocado = location.state?.servico;
    if (agenda.servicos.some((s) => s.id === tocado)) return { servicos: [tocado] };
    return lerRascunho(slug, agenda) ?? {};
  });
  useEffect(() => apagarRascunho(slug), [slug]);

  const [servicos, setServicos] = useState(inicial.servicos ?? []);
  const [profissionalId, setProfissionalId] = useState(inicial.profissionalId ?? 'qualquer');
  const [data, setData] = useState(inicial.data && inicial.data >= hojeBrasilia() ? inicial.data : hojeBrasilia());
  const [slot, setSlot] = useState(inicial.slot ?? null);
  const [porte, setPorte] = useState(inicial.porte ?? '');
  const [pet, setPet] = useState(inicial.pet ?? { nome: '', especie: 'Cão', raca: '' });
  const [observacao, setObservacao] = useState(inicial.observacao ?? '');
  const [contato, setContato] = useState({ nome: '', telefone: '', email: '' });
  const [trocarPessoa, setTrocarPessoa] = useState(false);
  const [reloadToken, setReloadToken] = useState(0);
  const [slotAviso, setSlotAviso] = useState(null);
  const [erro, setErro] = useState(null);
  const [campos, setCampos] = useState({});
  const [enviando, setEnviando] = useState(false);
  const titleRef = useRef(null);
  const errorRef = useRef(null);
  const keyRef = useRef(null);

  const escolhidos = useMemo(() => agenda.servicos.filter((s) => servicos.includes(s.id)), [agenda.servicos, servicos]);
  const fotos = loja.pagina?.equipe;
  const profissionais = useMemo(
    () =>
      agenda.profissionais
        .filter((p) => servicos.every((id) => p.servicos.includes(id)))
        .map((p) => ({ ...p, foto: fotos?.find((f) => f.profissionalId === p.id)?.foto ?? null })),
    [agenda.profissionais, servicos, fotos]
  );
  const profissional = profissionais.find((p) => p.id === profissionalId) ?? null;
  const precisaPorte = escolhidos.some((s) => s.exigePorte);
  const pedePet = ehPetShop(agenda) || precisaPorte;
  /* Quem marca: a conta (ou o convidado deste aparelho), ou nome e WhatsApp digitados agora. */
  const pedeContato = aceitaConvidado && (!signedIn || (isGuest && trocarPessoa));
  const pedeConta = !signedIn && !aceitaConvidado;
  const semCadastro = pedeContato || isGuest;

  /* Pets de quem já marcou por aqui. É só um atalho: se a lista não vier, o formulário segue igual. */
  const [petsSalvos, setPetsSalvos] = useState([]);
  const buscaPets = pedePet && signedIn && !pedeContato;
  useEffect(() => {
    if (!buscaPets) {
      setPetsSalvos([]);
      return undefined;
    }
    let vale = true;
    api.agendamentos().then(
      (r) => vale && setPetsSalvos(petsDosAgendamentos(r.agendamentos)),
      () => {}
    );
    return () => {
      vale = false;
    };
  }, [api, buscaPets]);
  const escolherPet = (p) => {
    setPet({ nome: p.nome, especie: p.especie, raca: p.raca });
    /* No último passo o horário já foi calculado para um porte: lá só aparecem pets desse porte. */
    if (!p.porte || p.porte === porte || (precisaPorte && id === 'dados')) return;
    setPorte(p.porte);
    if (precisaPorte) setSlot(null);
  };
  const outroPet = () => setPet({ nome: '', especie: 'Cão', raca: '' });

  /* ------------------------------------------------------------- passos
     O passo fica no endereço: o botão voltar do celular volta um passo, em vez de perder as escolhas. */
  const liberado = !servicos.length || !profissionais.length ? 0 : slot ? 2 : 1;
  const pedido = Math.max(0, PASSOS.findIndex(([k]) => k === params.get('passo')));
  const passo = Math.min(pedido, liberado);
  const id = PASSOS[passo][0];
  const irPara = (i, opcoes) => setParams(i ? { passo: PASSOS[i][0] } : {}, opcoes);
  const montou = useRef(false);

  useEffect(() => {
    if (pedido !== passo) irPara(passo, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pedido, passo]);

  /* Cada passo novo leva o foco ao título (leitor de tela anuncia); na chegada, quem recebe é o título da página. */
  useEffect(() => {
    if (!montou.current) {
      montou.current = true;
      return;
    }
    setErro(null);
    setCampos({});
    titleRef.current?.focus({ preventScroll: true });
    window.scrollTo({ top: 0, behavior: 'instant' });
  }, [passo]);

  /* Mudou o pedido: chave de envio nova (repetir o mesmo envio usa a mesma e não marca duas vezes). */
  useEffect(() => {
    keyRef.current = null;
  }, [servicos, profissionalId, slot, porte, pet, observacao]);

  /* ---------------------------------------------------------- resumo
     O horário escolhido traz duração e total da API (com o porte e o valor do profissional); sem ele, a tabela de serviços. */
  const semPorte = precisaPorte && !porte;
  const soma = (f) => escolhidos.reduce((s, sv) => s + (f(sv) ?? 0), 0);
  const total = Number.isFinite(slot?.total) ? slot.total : semPorte ? soma(precoMinimoServico) : soma((sv) => servicoPorPorte(sv, porte).preco);
  const duracao = Number.isFinite(slot?.duracaoMin) ? slot.duracaoMin : semPorte ? null : soma((sv) => servicoPorPorte(sv, porte).duracao);
  const quem = slot?.profissionalNome ?? profissional?.nome ?? null;
  const resumo = slot ? `${quandoCurto(slot.inicio)}${quem ? ` com ${quem}` : ''}` : escolhidos.map((s) => s.nome).join(' + ');

  const alternarServico = (sid) => {
    const novos = servicos.includes(sid) ? servicos.filter((x) => x !== sid) : [...servicos, sid];
    setServicos(novos);
    setSlot(null);
    setSlotAviso(null);
    setErro(null);
    /* A pessoa escolhida só continua se fizer tudo que está marcado. */
    const continua = agenda.profissionais.some((p) => p.id === profissionalId && novos.every((s) => p.servicos.includes(s)));
    if (!continua) setProfissionalId('qualquer');
  };
  const escolherQuem = (pid) => {
    setProfissionalId(pid);
    setSlot(null);
    setSlotAviso(null);
  };

  const falha = (mensagem, detalhes) => {
    const lista = detalhes && typeof detalhes === 'object' ? detalhes : {};
    setErro(mensagem);
    setCampos(lista);
    /* Leva ao primeiro campo com erro; sem campo, ao aviso. */
    setTimeout(() => (document.querySelector('.pv-book [aria-invalid="true"]') ?? errorRef.current)?.focus(), 0);
  };

  const avancar = () => {
    if (id === 'servico') {
      if (!servicos.length) return falha('Escolha pelo menos um serviço.');
      if (!profissionais.length) return falha('Ninguém faz esses serviços juntos. Marque em horários separados.');
    }
    if (id === 'horario') {
      if (semPorte) return falha('Escolha o porte do pet para ver os horários.', { 'pet.porte': 'Escolha o porte do pet.' });
      if (!slot) return document.getElementById('ag-horarios-titulo')?.focus();
    }
    irPara(passo + 1);
  };

  const guardar = () => guardarRascunho(slug, { servicos, slot, profissionalId, data, porte, pet, observacao });

  const enviar = async (event) => {
    event.preventDefault();
    if (enviando) return;
    setErro(null);
    setCampos({});
    const faltas = validaDados({ pedePet, pet, porte, pedeContato, semCadastro, contato });
    if (Object.keys(faltas).length) return falha('Confira os campos marcados.', faltas);
    keyRef.current ??= newKey();
    setEnviando(true);
    try {
      if (pedeContato) {
        await startGuest({ nome: contato.nome.trim(), telefone: contato.telefone });
        setTrocarPessoa(false);
      }
      const email = semCadastro ? contato.email.trim() : '';
      const { agendamento } = await api.criarAgendamento({
        servicos,
        profissionalId: slot.profissionalId,
        inicio: slot.inicio,
        ...(pedePet ? { pet: { nome: pet.nome.trim(), especie: pet.especie, raca: pet.raca.trim(), porte }, porte } : {}),
        ...(email ? { emailContato: email } : {}),
        observacao: observacao.trim(),
        idempotencyKey: keyRef.current,
      });
      navigate(path(`agendamentos/${agendamento.id}`), {
        state: { novo: true, estado: agendamento.estado, email: avisaPorEmail && (Boolean(email) || !semCadastro) },
        replace: true,
      });
    } catch (e) {
      if (['SLOT_TAKEN', 'TOO_SOON', 'TOO_FAR', 'INVALID_SLOT'].includes(e.code)) {
        /* Horário ocupado (outra pessoa foi mais rápida) ou fora da janela: volta aos horários, já recarregados. */
        setSlot(null);
        setSlotAviso(
          e.code === 'SLOT_TAKEN'
            ? 'Esse horário acabou de ser ocupado por outra pessoa. Escolha outro horário da lista atualizada.'
            : e.message
        );
        setReloadToken((n) => n + 1);
      } else {
        falha(e.message ?? 'Não foi possível enviar o agendamento.', e.details);
      }
    } finally {
      setEnviando(false);
    }
  };

  const botao =
    id === 'servico'
      ? { texto: 'Ver horários', falta: !servicos.length || !profissionais.length }
      : id === 'horario'
        ? { texto: slot ? 'Continuar' : 'Escolha a hora', falta: !slot }
        : { texto: enviando ? 'Agendando…' : 'Agendar', falta: false };

  return (
    <div className="p-booking pv-book">
      <PageTitle>{rot.agendar}</PageTitle>
      {signedIn ? <AgendaTabs atual="agendar" /> : null}

      <ol className="p-wsteps" aria-label="Passos do agendamento">
        {PASSOS.map(([k, nome], i) => (
          <li key={k} className={`p-wstep${i < passo ? ' p-wstep--done' : ''}${i === passo ? ' p-wstep--now' : ''}`} aria-current={i === passo ? 'step' : undefined}>
            <span className="p-wstep__bar" aria-hidden="true" />
            {i < passo ? (
              <button type="button" className="p-wstep__nome" onClick={() => irPara(i)} disabled={enviando}>
                {nome}
                <span className="sr-only"> (concluído, voltar)</span>
              </button>
            ) : (
              <span className="p-wstep__nome">{nome}</span>
            )}
          </li>
        ))}
      </ol>

      {erro ? (
        <div className="p-notice p-notice--danger" role="alert" tabIndex={-1} ref={errorRef}>
          <PIcon name="alert" />
          <div className="p-notice__body">{erro}</div>
        </div>
      ) : null}

      <section className="p-step-panel" aria-labelledby="ag-passo-titulo">
        <h2 className="p-h2" id="ag-passo-titulo" tabIndex={-1} ref={titleRef}>
          {id === 'servico' && 'O que você quer fazer?'}
          {id === 'horario' && 'Qual horário fica melhor?'}
          {id === 'dados' && 'Confira e agende'}
        </h2>

        {id === 'servico' ? (
          <fieldset className="p-fieldset p-fieldset--flat">
            <legend className="sr-only">Serviços</legend>
            <p className="p-muted p-small">Você pode escolher {agenda.servicos.length > SERVICOS_MAX ? `até ${SERVICOS_MAX}` : 'mais de um'}.</p>
            {agruparPorCategoria(agenda.servicos).map(([categoria, lista]) => (
              <div key={categoria} className="pv-servcat">
                {categoria ? <h3 className="pv-servcat__t">{categoria}</h3> : null}
                <ul className="p-services">
                  {lista.map((sv) => {
                    const marcado = servicos.includes(sv.id);
                    return (
                      <li key={sv.id}>
                        <label className={`p-service${marcado ? ' p-service--on' : ''}`}>
                          <input type="checkbox" checked={marcado} disabled={!marcado && servicos.length >= SERVICOS_MAX} onChange={() => alternarServico(sv.id)} />
                          <ServicoTexto servico={sv} />
                        </label>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
            {agenda.servicos.length === 0 ? <Notice tone="warn">A loja ainda não publicou serviços para agendar.</Notice> : null}
            {servicos.length && !profissionais.length ? (
              <Notice tone="warn">Ninguém faz esses serviços juntos. Desmarque um deles e agende em horários separados.</Notice>
            ) : null}
          </fieldset>
        ) : null}

        {id === 'horario' ? (
          <>
            <QuemAtende profissionais={profissionais} value={profissionalId} onChange={escolherQuem} rotulos={rot} />
            {precisaPorte ? <PetsSalvos pets={petsSalvos} atual={pet} onEscolher={escolherPet} onOutro={outroPet} /> : null}
            {precisaPorte ? <PortePicker value={porte} onChange={(v) => (setPorte(v), setSlot(null))} error={campos['pet.porte']} /> : null}
            {semPorte ? (
              <p className="p-muted">Escolha o porte para ver os horários, porque a duração muda com ele.</p>
            ) : (
              <SlotPicker
                servicoIds={servicos}
                profissionalId={profissional?.id ?? null}
                profissionalNome={profissional?.nome}
                onQualquer={() => escolherQuem('qualquer')}
                porte={precisaPorte ? porte : undefined}
                regras={regras}
                data={data}
                onData={(d) => (setData(d), setSlot(null), setSlotAviso(null))}
                value={slot}
                onChange={setSlot}
                onPrimeiro={(s, d) => (setData(d), setSlot(s), setSlotAviso(null))}
                reloadToken={reloadToken}
                rotulos={rot}
                notice={slotAviso}
              />
            )}
          </>
        ) : null}

        {id === 'dados' ? (
          <PassoDados
            resumo={{ escolhidos, porte, quem, papel: rot.profissional, slot, total, duracao }}
            regras={regras}
            lojaFechada={loja.abertoAgora === false}
            pet={
              pedePet
                ? {
                    dados: pet,
                    set: setPet,
                    porte,
                    setPorte,
                    escolhePorte: !precisaPorte,
                    salvos: precisaPorte ? petsSalvos.filter((p) => !p.porte || p.porte === porte) : petsSalvos,
                    escolher: escolherPet,
                    outro: outroPet,
                  }
                : null
            }
            quemMarca={{
              carregando: session.status === 'loading',
              conta: signedIn ? session.account : null,
              isGuest,
              pedeConta,
              pedeContato,
              semCadastro,
              avisaPorEmail,
              contato,
              setContato,
              trocar: isGuest && !trocarPessoa ? () => setTrocarPessoa(true) : null,
              desistir: isGuest && trocarPessoa ? () => setTrocarPessoa(false) : null,
              guardar,
            }}
            observacao={observacao}
            setObservacao={setObservacao}
            erros={campos}
            onSubmit={enviar}
          />
        ) : null}
      </section>

      <div className="pv-bookbar">
        {passo > 0 ? (
          <button type="button" className="pv-bookbar__voltar" onClick={() => irPara(passo - 1)} disabled={enviando} aria-label="Voltar um passo">
            <PIcon name="back" />
          </button>
        ) : null}
        <p className="pv-bookbar__resumo" role="status">
          {escolhidos.length ? (
            <>
              <strong>
                {semPorte ? 'a partir de ' : ''}
                {brl(total)}
                {duracao ? <span> em {duracaoEmTexto(duracao)}</span> : null}
              </strong>
              <small>{resumo}</small>
            </>
          ) : (
            <small>Nenhum serviço escolhido</small>
          )}
        </p>
        {id === 'dados' ? (
          pedeConta ? (
            <Link className="p-btn p-btn--primary pv-bookbar__go" to={path('entrar')} state={{ from: path('agendar?passo=dados') }} onClick={guardar}>
              Entrar
            </Link>
          ) : (
            <button type="submit" form="ag-dados" className="p-btn p-btn--primary pv-bookbar__go" disabled={enviando || session.status === 'loading'}>
              {botao.texto}
            </button>
          )
        ) : (
          <button type="button" className="p-btn p-btn--primary pv-bookbar__go" onClick={avancar} aria-disabled={botao.falta || undefined}>
            {botao.texto}
          </button>
        )}
      </div>
    </div>
  );
}
