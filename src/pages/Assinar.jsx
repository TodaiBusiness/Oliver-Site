import { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import SiteShell from '../components/SiteShell.jsx';
import Icon from '../components/Icon.jsx';
import Stepper from '../components/subscribe/Stepper.jsx';
import StepCompany from '../components/subscribe/StepCompany.jsx';
import StepDay from '../components/subscribe/StepDay.jsx';
import PlanOptions from '../components/subscribe/PlanOptions.jsx';
import StepPix from '../components/subscribe/StepPix.jsx';
import PixPayment, { PixExpired } from '../components/subscribe/PixPayment.jsx';
import { hasPlanOptions, leadFor, monthlyOf, submitLabel } from '../components/subscribe/offer.js';
import Unavailable from '../components/subscribe/Unavailable.jsx';
import { deadlineLabel, loadPurchase, savePurchase, toPurchase } from '../components/subscribe/pixPurchase.js';
import StepCard, { cardErrors } from '../components/subscribe/StepCard.jsx';
import Summary from '../components/subscribe/Summary.jsx';
import useQuote from '../components/subscribe/useQuote.js';
import Success from '../components/subscribe/Success.jsx';
import { api, ApiError } from '../api/client.js';
import { allowedChoice } from '../../shared/subscription.js';
import { isValidTaxId, onlyDigits } from '../../shared/taxId.js';
import { parseExpiry } from '../../shared/billing.js';
import { PRODUCT } from '../data/product.js';
import { REFUND_PITCH } from '../../shared/plan.js';
import { WHATSAPP_MESSAGES } from '../data/company.js';
import { createWhatsAppLink, whatsappLinkProps } from '../utils/contact.js';

const EMPTY = {
  companyName: '', contactName: '', taxId: '', email: '', phone: '', devices: 1, acceptTerms: false, billingDay: null,
  cycle: 'monthly', method: 'card', addons: [],
};
const EMPTY_CARD = { number: '', holderName: '', expiry: '', ccv: '', postalCode: '', addressNumber: '' };

/** O preço da instalação mudou entre a tela e o envio: cota de novo e pede para confirmar. */
const PRICE_CODES = ['INSTALACAO_MUDOU', 'OFERTA_VENCIDA'];

const OfferLink = () => (
  <a className="inline-link" href={createWhatsAppLink(WHATSAPP_MESSAGES.offerExpired)} {...whatsappLinkProps}>
    Pedir um link novo no WhatsApp
  </a>
);

/** Nome curto (barra de etapas) e título de cada etapa. */
function stepsFor({ withPlan, method }) {
  return [
    { label: 'Empresa', title: 'Sobre a sua empresa' },
    withPlan ? { label: 'Plano', title: 'Plano e vencimento' } : { label: 'Vencimento', title: 'Dia do vencimento' },
    method === 'pix' ? { label: 'Pix', title: 'Pagamento com Pix' } : { label: 'Cartão', title: 'Dados do cartão' },
  ];
}

/** Campos de cada etapa, para o erro do servidor levar a pessoa ao lugar certo. */
const COMPANY_FIELDS = ['companyName', 'contactName', 'taxId', 'email', 'phone', 'devices', 'addons', 'acceptTerms'];
const PLAN_FIELDS = ['cycle', 'method', 'billingDay'];

/** A API pode nomear o campo do cartão sem o prefixo; unifica para o que a tela usa. */
const ALIASES = {
  number: 'card.number', holdername: 'card.holderName', expirymonth: 'card.expiryMonth',
  expiryyear: 'card.expiryMonth', ccv: 'card.ccv', postalcode: 'holder.postalCode', addressnumber: 'holder.addressNumber',
};
const CANON = Object.fromEntries(
  [...COMPANY_FIELDS, ...PLAN_FIELDS, 'card.number', 'card.holderName', 'card.expiryMonth', 'card.ccv', 'holder.postalCode', 'holder.addressNumber']
    .map((k) => [k.toLowerCase(), k])
);

function normalizeErrors(details) {
  const out = {};
  if (!details || typeof details !== 'object') return out;
  for (const [key, value] of Object.entries(details)) {
    const lower = key.toLowerCase();
    const name = CANON[lower] ?? ALIASES[lower];
    if (name) out[name] = Array.isArray(value) ? value[0] : value;
  }
  return out;
}

function companyProblems(v) {
  const found = {};
  if (v.companyName.trim().length < 2) found.companyName = 'Informe o nome da empresa.';
  if (v.contactName.trim().length < 2) found.contactName = 'Informe o seu nome.';
  if (!isValidTaxId(v.taxId)) found.taxId = 'Confira o CPF ou o CNPJ.';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v.email.trim())) found.email = 'Confira o e-mail: é para onde enviamos o código.';
  if (onlyDigits(v.phone).length < 8) found.phone = 'Informe um telefone com DDD.';
  if (!v.acceptTerms) found.acceptTerms = 'Aceite os termos para continuar.';
  return found;
}

export default function Assinar() {
  const reduce = useReducedMotion();
  const [step, setStep] = useState(0);
  const [dir, setDir] = useState(1);
  const [values, setValues] = useState(EMPTY);
  const [card, setCardState] = useState(EMPTY_CARD);
  const [errors, setErrors] = useState({});
  const [submitted, setSubmitted] = useState(false);
  const [problem, setProblem] = useState(null);
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState(null);
  /* Compra no Pix, inclusive a que já estava aberta quando a página recarregou. */
  const [purchase, setPurchase] = useState(loadPurchase);
  /* Instalação negociada: o código vem no link; vencido, deixa de ir. */
  const [params] = useSearchParams();
  const [offerDropped, setOfferDropped] = useState(false);
  const installOffer = offerDropped ? '' : (params.get('oferta') ?? '');
  const [notice, setNotice] = useState(null);
  const purchaseRef = useRef(purchase);
  const headingRef = useRef(null);
  const alertRef = useRef(null);
  const first = useRef(true);

  const { cycle, method, addons, billingDay } = values;
  const devices = Number(values.devices);
  const quotation = useQuote({ devices, billingDay, cycle, method, addons, installOffer, enabled: !purchase && !result });
  const { loading: quoting, ready, failed, offer, quote } = quotation;
  /* O servidor não confirmou o valor desta escolha: a tela não mostra número nenhum como certo. */
  const unknown = Boolean(offer) && failed;
  const total = monthlyOf({ quote, ready, offer, devices, addons });
  const withPlan = hasPlanOptions(offer);
  const steps = stepsFor({ withPlan, method });
  /* Sem a oferta do servidor (API antiga) a estimativa basta, como sempre foi. */
  const canConfirm = !quoting && (!offer || ready);
  const finish = submitLabel(unknown ? null : quote, method);
  const closed = quote.options?.available === false;
  const offerExpired = offerDropped || quote.offerExpired === true;
  const form = !result && !purchase && !closed && !quotation.first;

  /* Dado de cartão só vive em memória: sai junto com a página. Compra encerrada também não fica para a próxima visita. */
  useEffect(() => () => {
    setCardState(EMPTY_CARD);
    if (purchaseRef.current && purchaseRef.current.state !== 'awaiting_pix') savePurchase(null);
  }, []);

  /* O servidor deixou de vender algo que estava escolhido: volta para o que existe e avisa. */
  useEffect(() => {
    if (!failed || !quote.options) return;
    const allowed = allowedChoice({ cycle, method, addons }, quote);
    if (allowed.cycle === cycle && allowed.method === method && allowed.addons.length === addons.length) return;
    setValues((current) => ({ ...current, ...allowed }));
    setNotice('Uma das opções escolhidas não está mais disponível. Confira o resumo antes de continuar.');
  }, [failed, quote, cycle, method, addons]);

  const keepPurchase = useCallback((next) => {
    purchaseRef.current = next;
    setPurchase(next);
    savePurchase(next);
  }, []);
  const onPixState = useCallback((state) => keepPurchase({ ...purchaseRef.current, state }), [keepPurchase]);

  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    headingRef.current?.focus({ preventScroll: false });
  }, [step, result, purchase?.state]);

  useEffect(() => {
    if (problem) alertRef.current?.focus();
  }, [problem]);

  const set = (name, value) => {
    setValues((c) => ({ ...c, [name]: value }));
    setErrors((e) => (e[name] ? { ...e, [name]: undefined } : e));
  };
  const setCard = (name, value) => {
    setCardState((c) => ({ ...c, [name]: value }));
    setErrors((e) => {
      const key = { number: 'card.number', holderName: 'card.holderName', expiry: 'card.expiryMonth', ccv: 'card.ccv', postalCode: 'holder.postalCode', addressNumber: 'holder.addressNumber' }[name];
      return e[key] ? { ...e, [key]: undefined } : e;
    });
  };

  /* Trocar o ciclo pode tirar o Pix de cena; escolher Pix esquece o cartão digitado. */
  const choose = (change) => {
    setValues((c) => ({ ...c, ...allowedChoice({ cycle: c.cycle, method: c.method, addons: c.addons, ...change }, offer) }));
    setErrors((e) => ({ ...e, cycle: undefined, method: undefined }));
    setNotice(null);
    if (change.method === 'pix') setCardState(EMPTY_CARD);
  };

  const go = (to) => {
    setDir(to > step ? 1 : -1);
    setProblem(null);
    setNotice(null);
    setStep(to);
  };

  function next() {
    if (step === 0) {
      const found = companyProblems(values);
      setErrors(found);
      if (Object.keys(found).length) return;
    }
    if (step === 1) {
      if (!values.billingDay) {
        setErrors({ billingDay: 'Escolha o dia 15, 20 ou 30.' });
        return;
      }
      setErrors({});
    }
    go(step + 1);
  }

  async function submit(event) {
    event.preventDefault();
    if (sending || !canConfirm) return;
    setProblem(null);
    setNotice(null);
    setSubmitted(true);
    const pix = method === 'pix';
    if (!pix && Object.values(cardErrors(card)).some(Boolean)) return;

    const exp = pix ? null : parseExpiry(card.expiry);
    setSending(true);
    try {
      const data = await api.post('/subscribe', {
        companyName: values.companyName,
        contactName: values.contactName,
        taxId: values.taxId,
        email: values.email,
        phone: values.phone,
        devices: values.devices,
        billingDay: values.billingDay,
        acceptTerms: true,
        cycle,
        method,
        addons,
        /* A instalação que a pessoa viu: valor diferente no servidor não é cobrado. */
        installPrice: quote.installAmount ?? 0,
        ...(installOffer && !quote.offerExpired ? { installOffer } : {}),
        ...(pix ? {} : {
          card: { holderName: card.holderName, number: card.number, expiryMonth: exp.month, expiryYear: exp.year, ccv: card.ccv },
          holder: { postalCode: card.postalCode, addressNumber: card.addressNumber },
        }),
      });
      setCardState(EMPTY_CARD);
      if (data.status === 'awaiting_pix') {
        /* O que a API não repetir na resposta vale o que a tela acabou de mostrar. */
        const { nextDueDate, amount, installAmount } = quote;
        keepPurchase(toPurchase({ billingDay, nextDueDate, amount, installAmount, cycle, method, ...data }));
      } else {
        setResult(data);
      }
    } catch (failure) {
      if (failure instanceof ApiError && failure.status === 400 && failure.details) {
        const found = normalizeErrors(failure.details);
        setErrors(found);
        if (COMPANY_FIELDS.some((k) => found[k])) go(0);
        else if (PLAN_FIELDS.some((k) => found[k])) {
          go(1);
          if (!found.billingDay) setProblem({ code: 'DADOS', message: found.cycle ?? found.method });
        }
        else setProblem({ code: 'DADOS', message: 'Confira os campos destacados.' });
      } else if (failure instanceof ApiError && failure.status === 402) {
        setProblem({ code: 'CARTAO_RECUSADO', message: 'O cartão foi recusado. Confira os dados ou tente com outro cartão. Nenhuma cobrança foi feita.' });
      } else if (failure instanceof ApiError && PRICE_CODES.includes(failure.code)) {
        /* Não reenvia sozinho: a pessoa lê o novo valor e confirma. */
        if (failure.code === 'OFERTA_VENCIDA') setOfferDropped(true);
        setProblem({ code: failure.code, message: failure.message });
        quotation.retry();
      } else {
        setProblem({
          code: 'ERRO',
          message: failure instanceof ApiError ? failure.message : 'Não foi possível concluir agora. Tente de novo em instantes.',
        });
      }
    } finally {
      setSending(false);
    }
  }

  /** Do Pix (vencido ou ainda valendo) de volta ao formulário, com o que já foi preenchido. */
  function restart() {
    const stillValid = purchase?.state === 'awaiting_pix' && purchase.deadline > Date.now();
    setNotice(stillValid ? `O Pix anterior ainda vale até ${deadlineLabel(purchase.deadline)}. Se for contratar de outro jeito, não pague aquele código.` : null);
    setProblem(null);
    setSubmitted(false);
    keepPurchase(null);
    setStep(values.companyName ? (stillValid ? 1 : 2) : 0);
  }

  function useAnotherCard() {
    setCardState(EMPTY_CARD);
    setSubmitted(false);
    setErrors({});
    setProblem(null);
    setTimeout(() => document.getElementById('sub-cc-numero')?.focus(), 0);
  }

  const slide = {
    initial: reduce ? { opacity: 0 } : { opacity: 0, x: 28 * dir },
    animate: { opacity: 1, x: 0 },
    exit: reduce ? { opacity: 0 } : { opacity: 0, x: -28 * dir },
    transition: { duration: reduce ? 0 : 0.28, ease: [0.22, 1, 0.36, 1] },
  };

  const paid = purchase?.state === 'paid' ? { ...purchase, status: 'paid' } : null;
  const lead = purchase || (result && offer) || (!result && closed) ? null : leadFor({ quote, unknown: quotation.first || unknown });

  return (
    <SiteShell>
      <div className="sub">
        <header className="sub__head">
          <h1 className="sub__title">Assine o {PRODUCT.name}</h1>
          {form ? <p className="sub-badge sub-badge--head">{REFUND_PITCH}</p> : null}
          {lead ? <p className="sub__lead">{lead}</p> : null}
        </header>

        {result || purchase ? (
          <div className="sub__panel sub__panel--done">
            {result || paid ? (
              <Success result={result ?? paid} ref={headingRef} />
            ) : purchase.state === 'expired' ? (
              <PixExpired onRestart={restart} ref={headingRef} />
            ) : (
              <PixPayment purchase={purchase} onState={onPixState} onRestart={restart} ref={headingRef} />
            )}
          </div>
        ) : closed ? (
          <div className="sub__panel sub__panel--done">
            <Unavailable ref={headingRef} />
          </div>
        ) : quotation.first ? (
          /* Antes da primeira resposta não dá para saber se a assinatura está ligada. */
          <p className="sub-wait" role="status">
            <span className="account__spinner" aria-hidden="true" />
            Conferindo a assinatura on-line…
          </p>
        ) : (
          <>
            {offerExpired && problem?.code !== 'OFERTA_VENCIDA' ? (
              <div className="alert alert--info sub__notice" role="status">
                <Icon name="sparkles" size={16} />
                <p>O link com o valor combinado venceu ou não vale mais: o valor mostrado é o normal. <OfferLink /></p>
              </div>
            ) : null}
            <Stepper steps={steps.map((item) => item.label)} current={step} onGo={go} />
            <div className="sub__layout">
              <form className="sub__panel" onSubmit={step === 2 ? submit : (e) => { e.preventDefault(); next(); }} noValidate>
                <h2 className="sub__step-title" tabIndex={-1} ref={headingRef}>
                  <span className="sub__step-count">Etapa {step + 1} de 3</span> {steps[step].title}
                </h2>

                {notice ? (
                  <div className="alert alert--info sub__alert" role="status">
                    <Icon name="sparkles" size={16} />
                    <p>{notice}</p>
                  </div>
                ) : null}

                {problem ? (
                  <div className="alert alert--error sub__alert" role="alert" tabIndex={-1} ref={alertRef}>
                    <Icon name="close" size={16} />
                    <div>
                      <p>{problem.message}</p>
                      {problem.code === 'CARTAO_RECUSADO' ? (
                        <button type="button" className="sub__link" onClick={useAnotherCard}>Usar outro cartão</button>
                      ) : null}
                      {problem.code === 'OFERTA_VENCIDA' ? <OfferLink /> : null}
                    </div>
                  </div>
                ) : null}

                <div className="sub__stage">
                  <AnimatePresence mode="wait" initial={false} custom={dir}>
                    <motion.div key={step} {...slide}>
                      {step === 0 ? (
                        <StepCompany values={values} errors={errors} set={set} setValues={setValues} total={total} addons={offer?.addons ?? []} />
                      ) : null}
                      {step === 1 ? (
                        <StepDay billingDay={billingDay} quote={quote} quoting={quoting} unknown={unknown} error={errors.billingDay} onChange={(d) => { set('billingDay', d); }}>
                          {withPlan ? (
                            <PlanOptions
                              offer={offer}
                              quote={quote}
                              ready={ready}
                              monthly={total}
                              cycle={cycle}
                              method={method}
                              onCycle={(value) => choose({ cycle: value })}
                              onMethod={(value) => choose({ method: value })}
                            />
                          ) : null}
                        </StepDay>
                      ) : null}
                      {step === 2 && method === 'card' ? <StepCard quote={quote} quoting={quoting} billingDay={billingDay} card={card} setCard={setCard} serverErrors={errors} submitted={submitted} /> : null}
                      {step === 2 && method === 'pix' ? <StepPix quote={quote} quoting={quoting} billingDay={billingDay} /> : null}
                    </motion.div>
                  </AnimatePresence>
                </div>

                {unknown ? (
                  <div className="alert alert--error sub__alert" role="alert">
                    <Icon name="close" size={16} />
                    <div>
                      <p>Não conseguimos confirmar o valor desta escolha agora.</p>
                      <button type="button" className="sub__link" onClick={quotation.retry}>Conferir de novo</button>
                    </div>
                  </div>
                ) : null}

                <div className="sub__actions">
                  {step > 0 ? (
                    <button type="button" className="btn btn--ghost" onClick={() => go(step - 1)} disabled={sending}>Voltar</button>
                  ) : <span />}
                  <button type="submit" className="btn btn--primary btn--lg" disabled={sending || (step === 2 && !canConfirm)}>
                    {step < 2 ? 'Continuar' : sending ? finish.busy : offer && quoting ? 'Conferindo o valor…' : finish.idle}
                    {step < 2 ? <Icon name="arrowRight" size={17} /> : null}
                  </button>
                </div>
              </form>

              <Summary
                quote={quote}
                quoting={quoting}
                unknown={unknown}
                total={total}
                devices={devices}
                billingDay={billingDay}
                number={card.number}
                method={method}
                addons={(offer?.addons ?? []).filter((addon) => addons.includes(addon.kind))}
              />
            </div>
          </>
        )}
      </div>
    </SiteShell>
  );
}
