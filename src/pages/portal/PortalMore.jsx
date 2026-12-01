import { useState } from 'react';
import { Link } from 'react-router-dom';
import { usePortal } from './PortalContext.jsx';
import { useRepeat } from './PortalOrders.jsx';
import { EmptyState, Field, Notice, PIcon, PageTitle, Spinner, useLoad } from './ui.jsx';
import { TABELAS, brl, chaveEndereco, enderecoCompleto, enderecoEmLinha, formatDate, formatDateTime } from './format.js';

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
              Ver o cardápio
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
                    {e.vencimento ? ` · vence em ${formatDate(e.vencimento)}` : ''}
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

const END_VAZIO = { apelido: '', rua: '', numero: '', complemento: '', bairro: '', cidade: '', uf: '', cep: '' };

/** Endereços salvos: escolher no finalizar; aqui dá para apelidar, incluir e remover. */
function Enderecos({ account }) {
  const { api, setAccount } = usePortal();
  const lista = account.enderecos ?? [];
  const [novo, setNovo] = useState(null);
  const [erro, setErro] = useState(null);
  const [salvando, setSalvando] = useState(false);
  const salvar = async (proxima) => {
    setErro(null);
    setSalvando(true);
    try {
      const { enderecos } = await api.salvarEnderecos(proxima);
      setAccount({ enderecos });
      setNovo(null);
    } catch (e) {
      setErro(e.message);
    } finally {
      setSalvando(false);
    }
  };
  const set = (k) => (e) => setNovo((v) => ({ ...v, [k]: e.target.value }));
  const principal = enderecoCompleto(account.endereco) ? account.endereco : null;
  return (
    <section className="pv-sec" aria-labelledby="a-end">
      <div className="pv-sec__head">
        <h2 className="pv-h3" id="a-end">
          Endereços
        </h2>
        {!novo && lista.length < 6 ? (
          <button type="button" className="p-btn p-btn--ghost p-btn--sm" onClick={() => setNovo(END_VAZIO)}>
            <PIcon name="plus" size={16} /> Novo endereço
          </button>
        ) : null}
      </div>
      {erro ? <Notice tone="danger">{erro}</Notice> : null}
      {!principal && !lista.length && !novo ? <p className="p-muted">Nenhum endereço salvo. O endereço de cada entrega fica guardado aqui para o próximo pedido.</p> : null}
      <ul className="pv-addrs">
        {principal ? (
          <li className="pv-addr">
            <PIcon name="home" size={20} />
            <span className="pv-addr__text">
              <strong>Endereço do cadastro</strong>
              <small>{enderecoEmLinha(principal)}</small>
            </span>
          </li>
        ) : null}
        {lista.map((e, i) => (
          <li key={chaveEndereco(e)} className="pv-addr">
            <PIcon name="pin" size={20} />
            <span className="pv-addr__text">
              <strong>{e.apelido || [e.rua, e.numero].filter(Boolean).join(', ')}</strong>
              <small>{enderecoEmLinha(e)}</small>
            </span>
            <button type="button" className="pv-iconbtn" onClick={() => salvar(lista.filter((_, j) => j !== i))} disabled={salvando} aria-label={`Remover o endereço ${enderecoEmLinha(e)}`}>
              <PIcon name="trash" size={18} />
            </button>
          </li>
        ))}
      </ul>
      {novo ? (
        <form
          className="pv-addform"
          onSubmit={(e) => {
            e.preventDefault();
            if (!enderecoCompleto(novo)) return setErro('Preencha rua, número, bairro e cidade.');
            salvar([novo, ...lista]);
          }}
        >
          <Field id="a-apelido" label="Nome do endereço" optional hint="Ex.: Casa, Trabalho">
            <input id="a-apelido" className="p-input" value={novo.apelido} onChange={set('apelido')} maxLength={30} aria-describedby="a-apelido-hint" />
          </Field>
          <div className="pv-grid-rua">
            <Field id="a-rua" label="Rua">
              <input id="a-rua" className="p-input" value={novo.rua} onChange={set('rua')} autoComplete="address-line1" maxLength={120} required />
            </Field>
            <Field id="a-num" label="Número">
              <input id="a-num" className="p-input" value={novo.numero} onChange={set('numero')} maxLength={20} required />
            </Field>
          </div>
          <Field id="a-comp" label="Complemento" optional>
            <input id="a-comp" className="p-input" value={novo.complemento} onChange={set('complemento')} maxLength={80} />
          </Field>
          <div className="p-grid2">
            <Field id="a-bairro" label="Bairro">
              <input id="a-bairro" className="p-input" value={novo.bairro} onChange={set('bairro')} maxLength={80} required />
            </Field>
            <Field id="a-cidade" label="Cidade">
              <input id="a-cidade" className="p-input" value={novo.cidade} onChange={set('cidade')} maxLength={80} required />
            </Field>
          </div>
          <div className="p-actions">
            <button type="submit" className="p-btn p-btn--primary" disabled={salvando}>
              {salvando ? 'Salvando…' : 'Salvar endereço'}
            </button>
            <button type="button" className="p-btn p-btn--ghost" onClick={() => (setNovo(null), setErro(null))}>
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
    <section className="pv-sec pv-sec--accent" aria-labelledby="a-senha">
      <h2 className="pv-h3" id="a-senha">
        <PIcon name="lock" size={18} /> Crie uma senha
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
                {formatDate(p.criadoEm)} · {brl(p.total)}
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
          <span className="p-muted p-small">{[a.email, a.telefone].filter(Boolean).join(' · ')}</span>
          {a.estabelecimento ? <span className="p-muted p-small">{a.estabelecimento}</span> : null}
        </div>
        {isGuest ? <span className="p-badge p-badge--info">Sem cadastro</span> : conta?.estado === 'ativa' ? <span className="p-badge p-badge--ok">{TABELAS[conta.tabela] ?? conta.tabela}</span> : null}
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
