import { useState } from 'react';
import { Link } from 'react-router-dom';
import AvisoCapsLock from '../../components/AvisoCapsLock.jsx';
import { usePortal } from './PortalContext.jsx';
import { useRepeat } from './PortalOrders.jsx';
import { EmptyState, Field, Notice, PIcon, PageTitle, Spinner, useLoad } from './ui.jsx';
import { TABELAS, brl, chaveEndereco, enderecoCompleto, enderecoEmLinha, formatDate, formatDateTime } from './format.js';
import EnderecoCampos, { ENDERECO_VAZIO, errosEndereco, partesDe } from './EnderecoCampos.jsx';
import { enderecoInteiro } from '../../../shared/endereco.js';
import { partesDoEndereco } from '../../api/portal.js';

/* ------------------------------------------------------------- fiado */
export function PortalFiado() {
  const { api, loja, path } = usePortal();
  const [state, reload] = useLoad(() => api.fiado().then((r) => r.fiado), [api]);

  if (!loja.data.fiadoAtivo || state.error?.status === 404) {
    return (
      <div>
        <PageTitle>Fiado</PageTitle>
        <EmptyState
          icon="wallet"
          title="Esta loja não usa fiado no portal"
          action={
            <Link className="p-btn p-btn--primary" to={path()}>
              Ver os produtos
            </Link>
          }
        >
          Para saber sobre pagamento a prazo, fale com a loja.
        </EmptyState>
      </div>
    );
  }
  if (state.status === 'loading') return <Spinner label="Carregando o fiado" />;
  if (state.status === 'error' && !state.data) {
    return (
      <EmptyState
        icon="alert"
        title="Não foi possível carregar o fiado"
        action={
          <button type="button" className="p-btn p-btn--primary" onClick={() => reload()}>
            Tentar de novo
          </button>
        }
      >
        {state.error?.message}
      </EmptyState>
    );
  }
  const f = state.data;
  return (
    <div>
      <PageTitle sub={f.atualizadoEm ? `Atualizado em ${formatDateTime(f.atualizadoEm)}.` : undefined}>Fiado</PageTitle>
      <Notice tone="info">Somente consulta. Para pagar ou combinar prazos, fale com a loja.</Notice>

      <dl className="p-balance">
        <div className="p-balance__item">
          <dt>Saldo em aberto</dt>
          <dd>{brl(f.saldo)}</dd>
        </div>
        <div className={`p-balance__item${f.vencido > 0 ? ' p-balance__item--late' : ''}`}>
          <dt>Vencido</dt>
          <dd>{brl(f.vencido)}</dd>
        </div>
        <div className="p-balance__item">
          <dt>Próximo vencimento</dt>
          <dd>{f.proximoVencimento ? formatDate(f.proximoVencimento) : 'Nenhum'}</dd>
        </div>
      </dl>

      <section className="p-section" aria-labelledby="f-ext">
        <h2 className="p-h2" id="f-ext">
          Extrato
        </h2>
        {f.extrato.length === 0 ? (
          <p className="p-muted">Sem movimentos recentes.</p>
        ) : (
          <ul className="p-lines p-lines--plain">
            {f.extrato.map((e, i) => (
              <li key={`${e.data}-${i}`} className="p-line p-line--plain">
                <div className="p-line__body">
                  <p className="p-line__name">{e.descricao || 'Movimento'}</p>
                  <p className="p-muted p-small">
                    {formatDate(e.data)}
                    {e.vencimento ? `. Vence em ${formatDate(e.vencimento)}` : ''}
                  </p>
                </div>
                <strong className={e.valor < 0 ? 'p-credit' : undefined}>
                  {e.valor < 0 ? `− ${brl(Math.abs(e.valor))}` : brl(e.valor)}
                  {e.valor < 0 ? <span className="sr-only"> (pagamento)</span> : null}
                </strong>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

/* ------------------------------------------------------------- conta */

/** Endereços salvos: escolher no finalizar; aqui dá para incluir, completar (os salvos antes do CEP) e remover. */
function Enderecos({ account }) {
  const { api, setAccount } = usePortal();
  const lista = account.enderecos ?? [];
  /* null = sem formulário; { indice: null } = novo; { indice: n } = completando o n-ésimo. */
  const [edicao, setEdicao] = useState(null);
  const [partes, setPartes] = useState(ENDERECO_VAZIO);
  const [apelido, setApelido] = useState('');
  const [erro, setErro] = useState(null);
  const [campos, setCampos] = useState({});
  const [salvando, setSalvando] = useState(false);
  const fechar = () => (setEdicao(null), setErro(null), setCampos({}));
  const abrir = (indice) => {
    const base = indice === null ? null : lista[indice];
    setPartes(partesDe(base));
    setApelido(base?.apelido ?? '');
    setErro(null);
    setCampos({});
    setEdicao({ indice });
  };
  const salvar = async (proxima) => {
    setErro(null);
    setSalvando(true);
    try {
      const { enderecos } = await api.salvarEnderecos(proxima);
      setAccount({ enderecos });
      fechar();
    } catch (e) {
      setErro(e.message);
    } finally {
      setSalvando(false);
    }
  };
  const principal = enderecoCompleto(account.endereco) ? account.endereco : null;
  return (
    <section className="pv-sec" aria-labelledby="a-end">
      <div className="pv-sec__head">
        <h2 className="pv-h3" id="a-end">
          Endereços
        </h2>
        {!edicao && lista.length < 6 ? (
          <button type="button" className="p-btn p-btn--ghost p-btn--sm" onClick={() => abrir(null)}>
            Adicionar endereço
          </button>
        ) : null}
      </div>
      {erro && !edicao ? <Notice tone="danger">{erro}</Notice> : null}
      {!principal && !lista.length && !edicao ? <p className="p-muted">Nenhum endereço salvo. O endereço de cada entrega fica guardado aqui para o próximo pedido.</p> : null}
      <ul className="pv-addrs">
        {principal ? (
          <li className="pv-addr">
            <span className="pv-addr__text">
              <strong>Endereço do cadastro</strong>
              <small>{enderecoEmLinha(principal)}</small>
            </span>
          </li>
        ) : null}
        {lista.map((e, i) => (
          <li key={chaveEndereco(e)} className="pv-addr">
            <span className="pv-addr__text">
              <strong>{e.apelido || [e.rua, e.numero].filter(Boolean).join(', ')}</strong>
              <small>{enderecoEmLinha(e)}</small>
              {!enderecoInteiro(e) ? (
                <button type="button" className="p-link pv-addr__fix" onClick={() => abrir(i)} disabled={salvando || Boolean(edicao)}>
                  Completar o endereço
                </button>
              ) : null}
            </span>
            <button type="button" className="pv-iconbtn" onClick={() => salvar(lista.filter((_, j) => j !== i))} disabled={salvando} aria-label={`Remover o endereço ${enderecoEmLinha(e)}`}>
              <PIcon name="trash" size={18} />
            </button>
          </li>
        ))}
      </ul>
      {edicao ? (
        <form
          className="pv-addform"
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            const faltas = errosEndereco(partes);
            setCampos(faltas);
            if (Object.keys(faltas).length) return setErro('Preencha CEP, rua, número, bairro, UF e cidade.');
            const pronto = { ...partesDoEndereco(partes), ...(apelido.trim() ? { apelido: apelido.trim() } : {}) };
            salvar(edicao.indice === null ? [pronto, ...lista] : lista.map((x, j) => (j === edicao.indice ? pronto : x)));
          }}
        >
          {erro ? <Notice tone="danger">{erro}</Notice> : null}
          <Field id="a-apelido" label="Nome do endereço" optional hint="Ex.: Casa, Trabalho">
            <input id="a-apelido" className="p-input" value={apelido} onChange={(e) => setApelido(e.target.value)} maxLength={30} aria-describedby="a-apelido-hint" />
          </Field>
          <EnderecoCampos id="a" value={partes} onChange={setPartes} erro={(k) => campos[k]} legend="Endereço" />
          <div className="p-actions">
            <button type="submit" className="p-btn p-btn--primary" disabled={salvando}>
              {salvando ? 'Salvando…' : 'Salvar endereço'}
            </button>
            <button type="button" className="p-btn p-btn--ghost" onClick={fechar}>
              Cancelar
            </button>
          </div>
        </form>
      ) : null}
    </section>
  );
}

/** Convidado cria senha e passa a entrar de qualquer aparelho (os pedidos continuam com ele). */
function CriarSenha() {
  const { api, setAccount } = usePortal();
  const [form, setForm] = useState({ email: '', password: '' });
  const [erro, setErro] = useState(null);
  const [campos, setCampos] = useState({});
  const [ok, setOk] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const submit = async (e) => {
    e.preventDefault();
    setErro(null);
    setCampos({});
    setEnviando(true);
    try {
      const { account } = await api.criarSenha({ email: form.email.trim(), password: form.password });
      setAccount(account);
      setOk(true);
    } catch (error) {
      setErro(error.message);
      setCampos(error.details ?? {});
    } finally {
      setEnviando(false);
    }
  };
  if (ok) {
    return (
      <Notice tone="ok" title="Senha criada">
        Agora você entra com o seu e-mail e a senha em qualquer aparelho. Seus pedidos continuam aqui.
      </Notice>
    );
  }
  return (
    <section className="pv-sec" aria-labelledby="a-senha">
      <h2 className="pv-h3" id="a-senha">
        Crie uma senha
      </h2>
      <p className="p-muted p-small">Você pediu sem cadastro e este aparelho está lembrado. Com uma senha, entra de qualquer celular ou computador e não perde o histórico.</p>
      <form className="p-form" onSubmit={submit}>
        {erro ? (
          <p className="p-field__error" role="alert">
            {erro}
          </p>
        ) : null}
        <Field id="a-email" label="E-mail" error={campos.email}>
          <input id="a-email" className="p-input" type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} autoComplete="email" inputMode="email" autoCapitalize="none" required />
        </Field>
        <Field id="a-pass" label="Senha" error={campos.password} hint="Pelo menos 10 caracteres, com letras e números.">
          <input id="a-pass" className="p-input" type="password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} autoComplete="new-password" required aria-describedby="a-pass-hint" />
          <AvisoCapsLock campo="a-pass" />
        </Field>
        <button type="submit" className="p-btn p-btn--primary p-btn--block" disabled={enviando}>
          {enviando ? 'Salvando…' : 'Criar senha'}
        </button>
      </form>
    </section>
  );
}

/** Últimos pedidos com "pedir de novo" de um toque. */
function PedidosRecentes() {
  const { api, path } = usePortal();
  const [state] = useLoad(() => api.pedidos().then((r) => r.pedidos), [api]);
  const { repeat, busy, error } = useRepeat();
  const pedidos = (state.data ?? []).slice(0, 3);
  if (state.status !== 'ready' || !pedidos.length) return null;
  return (
    <section className="pv-sec" aria-labelledby="a-ped">
      <div className="pv-sec__head">
        <h2 className="pv-h3" id="a-ped">
          Pedidos anteriores
        </h2>
        <Link className="p-link p-small" to={path('pedidos')}>
          Ver todos
        </Link>
      </div>
      {error ? <Notice tone="danger">{error}</Notice> : null}
      <ul className="pv-mini">
        {pedidos.map((p) => (
          <li key={p.id} className="pv-mini__item">
            <Link className="pv-mini__link" to={path(`pedidos/${p.id}`)}>
              <strong>{p.referencia}</strong>
              <span className="p-muted p-small">
                {formatDate(p.criadoEm)}, {brl(p.total)}
              </span>
              <span className="p-small pv-mini__items">{p.itens.map((i) => i.nome).join(', ')}</span>
            </Link>
            <button type="button" className="p-btn p-btn--ghost p-btn--sm" onClick={() => repeat(p)} disabled={Boolean(busy)}>
              <PIcon name="repeat" size={16} /> {busy === p.id ? 'Conferindo…' : 'Pedir de novo'}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function PortalAccount() {
  const { session, signOut, path, isGuest } = usePortal();
  const [confirmarSaida, setConfirmarSaida] = useState(false);
  const a = session.account;
  const conta = session.conta;
  const inicial = (a.nome ?? '?').trim().charAt(0).toUpperCase();

  return (
    <div className="pv-narrow">
      <PageTitle>Minha conta</PageTitle>

      <section className="pv-profile" aria-label="Seus dados">
        <span className="pv-profile__avatar" aria-hidden="true">
          {inicial}
        </span>
        <div className="pv-profile__id">
          <strong>{a.nome}</strong>
          {a.email ? <span className="p-muted">{a.email}</span> : null}
          {a.telefone ? <span className="p-muted">{a.telefone}</span> : null}
          {a.estabelecimento ? <span className="p-muted">{a.estabelecimento}</span> : null}
          {isGuest ? <span className="pv-profile__tag">Pedindo sem cadastro</span> : conta?.estado === 'ativa' ? <span className="pv-profile__tag">Preços de {String(TABELAS[conta.tabela] ?? conta.tabela ?? '').toLowerCase()}</span> : null}
        </div>
      </section>

      {conta?.estado === 'pendente' ? (
        <Notice tone="warn" title="Cadastro em análise">
          Preços de atacado após aprovação da loja. Enquanto isso, você pede com preços de varejo. Avisaremos por e-mail.
        </Notice>
      ) : null}
      {conta?.estado === 'bloqueada' ? (
        <Notice tone="danger" title="Conta com restrição">
          A loja não liberou esta conta para pedidos. Fale diretamente com a loja.
        </Notice>
      ) : null}

      {isGuest ? <CriarSenha /> : null}
      <PedidosRecentes />
      <Enderecos account={a} />

      <p className="p-muted p-small">
        Para corrigir nome ou telefone, fale com a loja. Veja como cuidamos dos seus dados na{' '}
        <a className="p-link" href="/privacidade" target="_blank" rel="noopener noreferrer">
          política de privacidade
        </a>
        .
      </p>
      <div className="p-actions p-actions--stack">
        {!isGuest ? (
          <Link className="p-btn p-btn--ghost p-btn--block" to={path('esqueci-senha')}>
            Trocar a senha
          </Link>
        ) : null}
        {isGuest && confirmarSaida ? (
          <div className="p-confirm" role="group" aria-label="Confirmar saída">
            <p>Sem senha, você não consegue ver estes pedidos de novo depois de sair. Crie uma senha antes, se quiser guardar o histórico.</p>
            <div className="p-actions">
              <button type="button" className="p-btn p-btn--danger" onClick={signOut}>
                Sair mesmo assim
              </button>
              <button type="button" className="p-btn p-btn--ghost" onClick={() => setConfirmarSaida(false)}>
                Voltar
              </button>
            </div>
          </div>
        ) : (
          <button type="button" className="p-btn p-btn--ghost p-btn--block" onClick={isGuest ? () => setConfirmarSaida(true) : signOut}>
            <PIcon name="logout" size={18} /> {isGuest ? 'Esquecer este aparelho' : 'Sair da conta'}
          </button>
        )}
      </div>
    </div>
  );
}

export function PortalNotFound() {
  const { path } = usePortal();
  return (
    <EmptyState
      icon="search"
      title="Página não encontrada"
      action={
        <Link className="p-btn p-btn--primary" to={path()}>
          Ir para o início da loja
        </Link>
      }
    >
      O endereço não existe nesta loja.
    </EmptyState>
  );
}
