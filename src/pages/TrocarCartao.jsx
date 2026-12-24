import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import SiteShell from '../components/SiteShell.jsx';
import Icon from '../components/Icon.jsx';
import StepCard, { cardErrors } from '../components/subscribe/StepCard.jsx';
import { DoneMark } from '../components/subscribe/Success.jsx';
import { ApiError } from '../api/client.js';
import { fetchCardUpdate, sendCardUpdate } from '../api/subscribe.js';
import { formatBRL } from '../../shared/plan.js';
import { parseExpiry } from '../../shared/billing.js';
import { WHATSAPP_MESSAGES } from '../data/company.js';
import { createWhatsAppLink, whatsappLinkProps } from '../utils/contact.js';
import { readCardToken, storeCardToken } from '../utils/cardUpdateToken.js';

/* =========================================================================
   Troca do cartão da assinatura, pelo link que o cliente recebeu.
   -------------------------------------------------------------------------
   O código do link sai do endereço assim que a página abre (cardUpdateToken.js)
   e segue para o servidor no corpo do pedido. O cartão só vive em memória.
   ========================================================================= */

const EMPTY_CARD = { number: '', holderName: '', expiry: '', ccv: '', postalCode: '', addressNumber: '' };
const FIELD = {
  number: 'card.number', holderName: 'card.holderName', expiry: 'card.expiryMonth',
  ccv: 'card.ccv', postalCode: 'holder.postalCode', addressNumber: 'holder.addressNumber',
};

const formatDate = (value) => new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short' }).format(new Date(value));

export default function TrocarCartao() {
  const { token: fromUrl } = useParams();
  const navigate = useNavigate();
  const [token, setToken] = useState(readCardToken);
  const [view, setView] = useState({ state: 'loading' });
  const [attempt, setAttempt] = useState(0);

  /* Guarda o código na aba e limpa o endereço (e o histórico). */
  useEffect(() => {
    if (!fromUrl) return;
    storeCardToken(fromUrl);
    setToken(fromUrl);
    navigate('/trocar-cartao', { replace: true });
  }, [fromUrl, navigate]);

  const invalid = useCallback(() => {
    storeCardToken(null);
    setView({ state: 'invalid' });
  }, []);

  useEffect(() => {
    if (fromUrl) return undefined; // primeiro limpa o endereço
    if (!token) {
      setView({ state: 'invalid' });
      return undefined;
    }
    let active = true;
    setView({ state: 'loading' });
    fetchCardUpdate(token)
      .then((data) => active && setView({ state: 'form', data }))
      .catch((failure) => {
        if (!active) return;
        if (failure instanceof ApiError && failure.status === 404) invalid();
        else setView({ state: 'error', message: failure instanceof ApiError ? failure.message : 'Não foi possível abrir o link agora.' });
      });
    return () => {
      active = false;
    };
  }, [fromUrl, token, attempt, invalid]);

  function finish(result) {
    storeCardToken(null);
    setView((current) => ({ state: 'done', data: current.data, result }));
  }

  return (
    <SiteShell>
      <div className="sub">
        <CardUpdateView view={view} token={token} onInvalid={invalid} onDone={finish} onRetry={() => setAttempt((n) => n + 1)} />
      </div>
    </SiteShell>
  );
}

/** Cada situação da página, separada da busca para poder ser conferida sozinha. */
export function CardUpdateView({ view, token, onInvalid, onDone, onRetry }) {
  if (view.state === 'loading') {
    return (
      <div className="store-card" role="status">
        <ul className="sub-progress">
          <li className="sub-progress__item is-active">
            <span className="sub-progress__mark" aria-hidden="true" />
            <p className="sub-progress__title">Conferindo o seu link…</p>
          </li>
        </ul>
      </div>
    );
  }

  if (view.state === 'invalid') {
    return (
      <div className="store-card">
        <h1 className="store-card__title">Este link não vale mais.</h1>
        <p className="store-card__text">
          Cada link serve para uma troca e vale alguns dias. Se você acabou de trocar o cartão, está tudo certo: não precisa fazer
          de novo. Se não, peça um link novo.
        </p>
        <div className="store-card__actions">
          <a className="btn btn--primary" href={createWhatsAppLink(WHATSAPP_MESSAGES.cardUpdate)} {...whatsappLinkProps}>
            <Icon name="whatsapp" size={17} />
            Pedir um link novo
          </a>
          <Link className="btn btn--ghost" to="/minha-licenca">Minha licença</Link>
        </div>
      </div>
    );
  }

  if (view.state === 'error') {
    return (
      <div className="store-card">
        <h1 className="store-card__title">Não conseguimos abrir a troca do cartão.</h1>
        <p className="store-card__text">{view.message}</p>
        <div className="store-card__actions">
          <button type="button" className="btn btn--primary" onClick={onRetry}>Tentar de novo</button>
          <a className="btn btn--ghost" href={createWhatsAppLink(WHATSAPP_MESSAGES.cardUpdate)} {...whatsappLinkProps}>Falar no WhatsApp</a>
        </div>
      </div>
    );
  }

  if (view.state === 'done') return <Done data={view.data} result={view.result} />;
  return <Form data={view.data} token={token} onInvalid={onInvalid} onDone={onDone} />;
}

function Done({ data, result }) {
  const heading = useRef(null);
  useEffect(() => heading.current?.focus(), []);
  const confirming = result.status === 'pending';
  return (
    <div className="sub__panel sub__panel--done">
      <div className="sub-done">
        <DoneMark />
        <div>
          <h1 className="sub-done__title" tabIndex={-1} ref={heading}>Cartão trocado.</h1>
          <p className="sub-done__lead">
            {confirming
              ? 'Estamos confirmando o pagamento da cobrança em aberto. Não precisa digitar o cartão de novo: acompanhe em Minha licença.'
              : result.charged
                ? 'A cobrança em aberto foi paga no cartão novo. As próximas cobranças também vão nele.'
                : 'Nada foi cobrado agora. As próximas cobranças da assinatura vão no cartão novo.'}
          </p>
          <dl className="sub-done__list">
            <div><dt>Loja</dt><dd>{data.storeName}</dd></div>
            {result.cardLast4 ? <div><dt>Cartão novo</dt><dd>{`${result.cardBrand ?? ''} ****${result.cardLast4}`.trim()}</dd></div> : null}
            {confirming ? (
              <div><dt>Pagamento</dt><dd>Em confirmação</dd></div>
            ) : (
              <div><dt>Cobrado agora</dt><dd>{formatBRL(result.charged ? data.amount : 0)}</dd></div>
            )}
          </dl>
          <div className="sub-done__actions">
            <Link className="btn btn--primary" to="/minha-licenca">Minha licença</Link>
          </div>
        </div>
      </div>
    </div>
  );
}

function Form({ data, token, onInvalid, onDone }) {
  const [card, setCardState] = useState(EMPTY_CARD);
  const [errors, setErrors] = useState({});
  const [submitted, setSubmitted] = useState(false);
  const [sending, setSending] = useState(false);
  const [problem, setProblem] = useState(null);
  const alertRef = useRef(null);
  const { overdue, amount } = data;
  const current = data.cardLast4 ? `${data.cardBrand ?? ''} final ${data.cardLast4}`.trim() : null;

  useEffect(() => () => setCardState(EMPTY_CARD), []);
  useEffect(() => {
    if (problem) alertRef.current?.focus();
  }, [problem]);

  const setCard = (name, value) => {
    setCardState((c) => ({ ...c, [name]: value }));
    setErrors((e) => (e[FIELD[name]] ? { ...e, [FIELD[name]]: undefined } : e));
  };

  function anotherCard() {
    setCardState(EMPTY_CARD);
    setSubmitted(false);
    setErrors({});
    setProblem(null);
    setTimeout(() => document.getElementById('sub-cc-numero')?.focus(), 0);
  }

  async function submit(event) {
    event.preventDefault();
    if (sending) return;
    setProblem(null);
    setSubmitted(true);
    if (Object.values(cardErrors(card)).some(Boolean)) return;

    const exp = parseExpiry(card.expiry);
    setSending(true);
    try {
      const result = await sendCardUpdate({
        token,
        card: { holderName: card.holderName, number: card.number, expiryMonth: exp.month, expiryYear: exp.year, ccv: card.ccv },
        holder: { postalCode: card.postalCode, addressNumber: card.addressNumber },
      });
      onDone(result);
    } catch (failure) {
      setSending(false);
      const status = failure instanceof ApiError ? failure.status : 0;
      if (status === 404) onInvalid();
      else if (status === 402) {
        setProblem({ declined: true, message: failure.message });
      } else if (status === 400 && failure.details) {
        const found = failure.details;
        setErrors({ ...found, 'card.expiryMonth': found['card.expiryMonth'] ?? found['card.expiryYear'] });
        setProblem({ message: 'Confira os campos destacados.' });
      } else if (status === 409) setProblem({ unsure: true, message: failure.message });
      else if (status === 429) setProblem({ message: failure.message });
      else {
        /* Sem resposta: a troca pode ter sido feita. O link serve uma vez só, então reabrir a página tira a dúvida. */
        setProblem({ unsure: true, message: 'Não recebemos a confirmação da troca. Antes de tentar de novo, confira se ela já foi feita: se o link aparecer como usado, deu certo.' });
      }
    }
  }

  return (
    <>
      <header className="sub__head">
        <h1 className="sub__title">Trocar o cartão da assinatura</h1>
        <p className="sub__lead">
          {data.storeName}
          {current ? `. Cartão atual: ${current}.` : ''}
        </p>
      </header>
      <form className="sub__panel" onSubmit={submit} noValidate>
        <div className={`alert ${overdue ? 'alert--error' : 'alert--info'} sub-swap__note`}>
          <Icon name={overdue ? 'close' : 'check'} size={16} />
          <p>
            {overdue ? (
              <>Há uma cobrança em aberto de <strong>{formatBRL(amount)}</strong>. Ao trocar, ela é paga uma única vez no cartão novo.</>
            ) : (
              'Nada é cobrado agora. As próximas cobranças passam para o cartão novo.'
            )}
          </p>
        </div>

        {problem ? (
          <div className="alert alert--error sub__alert" role="alert" tabIndex={-1} ref={alertRef}>
            <Icon name="close" size={16} />
            <div>
              <p>{problem.message}</p>
              {problem.declined ? <button type="button" className="sub__link" onClick={anotherCard}>Usar outro cartão</button> : null}
              {problem.unsure ? <button type="button" className="sub__link" onClick={() => window.location.reload()}>Conferir agora</button> : null}
            </div>
          </div>
        ) : null}

        <div className="sub__stage">
          <StepCard card={card} setCard={setCard} serverErrors={errors} submitted={submitted} />
        </div>
        <div className="sub__actions sub-swap__actions">
          <button type="submit" className="btn btn--primary btn--lg" disabled={sending}>
            {sending ? 'Conferindo o cartão…' : overdue ? `Trocar e pagar ${formatBRL(amount)}` : 'Trocar o cartão'}
          </button>
        </div>
        {data.expiresAt ? <p className="sub-secure sub-swap__expiry">Este link vale até {formatDate(data.expiresAt)} e serve para uma troca.</p> : null}
      </form>
    </>
  );
}
