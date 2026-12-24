import { forwardRef, useCallback, useEffect, useRef, useState } from 'react';
import Icon from '../Icon.jsx';
import { fetchPixStatus } from '../../api/subscribe.js';
import { formatBRL } from '../../../shared/plan.js';
import { createWhatsAppLink, whatsappLinkProps } from '../../utils/contact.js';
import { WHATSAPP_MESSAGES } from '../../data/company.js';
import { countdown, deadlineLabel, GRACE_MS, pollDelay } from './pixPurchase.js';

/** Pergunta a situação do Pix de tempos em tempos, com a aba visível, até pagar ou vencer. */
function usePixStatus(purchaseId, onState) {
  const [check, setCheck] = useState({ at: null, failed: false });
  const [checking, setChecking] = useState(false);
  const run = useRef(() => {});

  useEffect(() => {
    let active = true;
    let busy = false;
    let failures = 0;
    let timer = 0;

    async function ask() {
      if (!active || busy) return;
      clearTimeout(timer);
      busy = true;
      setChecking(true);
      let status = null;
      try {
        ({ status } = await fetchPixStatus(purchaseId));
        failures = 0;
      } catch (failure) {
        /* A API não conhece mais a compra: venceu e foi limpa. */
        if (failure?.status === 404) status = 'expired';
        else failures += 1;
      }
      busy = false;
      if (!active) return;
      setChecking(false);
      setCheck((last) => (status ? { at: Date.now(), failed: false } : { at: last.at, failed: true }));
      if (status === 'paid' || status === 'expired') {
        onState(status);
        return;
      }
      if (!document.hidden) timer = setTimeout(ask, pollDelay(failures));
    }

    /* Aba escondida (a pessoa foi ao app do banco): para, e confere na hora em que ela volta. */
    const onVisible = () => {
      clearTimeout(timer);
      if (!document.hidden) ask();
    };
    document.addEventListener('visibilitychange', onVisible);
    run.current = ask;
    ask();
    return () => {
      active = false;
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [purchaseId, onState]);

  return { check, checking, askNow: useCallback(() => run.current(), []) };
}

function Copy({ payload }) {
  const [copied, setCopied] = useState(null);
  const field = useRef(null);
  const timer = useRef(0);
  useEffect(() => () => clearTimeout(timer.current), []);

  async function copy() {
    try {
      await navigator.clipboard.writeText(payload);
      setCopied(true);
    } catch {
      /* Navegador sem permissão: deixa o código selecionado para copiar à mão. */
      field.current?.select();
      setCopied(false);
    }
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setCopied(null), 4000);
  }

  return (
    <div className="sub-pix__copy">
      <label className="field__label" htmlFor="sub-pix-codigo">Pix copia e cola</label>
      <textarea id="sub-pix-codigo" ref={field} className="field__control sub-pix__code" readOnly rows={4} value={payload} onFocus={(event) => event.target.select()} />
      <button type="button" className="btn btn--primary btn--block" onClick={copy}>
        <Icon name={copied ? 'check' : 'layers'} size={17} />
        {copied ? 'Código copiado' : 'Copiar o código'}
      </button>
      <p className="sub-pix__copied" role="status">
        {copied === false ? 'Não deu para copiar sozinho. O código está selecionado: copie com o menu do aparelho.' : copied ? 'Agora cole no app do banco, em Pix copia e cola.' : ''}
      </p>
    </div>
  );
}

/** Uma linha do andamento: feito, em andamento (girando) ou por vir. */
function Progress({ state, title, children }) {
  return (
    <li className={`sub-progress__item is-${state}`}>
      <span className="sub-progress__mark" aria-hidden="true">
        {state === 'done' ? <Icon name="check" size={13} /> : null}
      </span>
      <div>
        <p className="sub-progress__title">{title}</p>
        {children}
      </div>
    </li>
  );
}

/** Pix gerado: QR Code, copia e cola, prazo e a espera do pagamento. */
const PixPayment = forwardRef(function PixPayment({ purchase, onState, onRestart }, headingRef) {
  const { purchaseId, payload, qrCodeImage, pixAmount, deadline } = purchase;
  const [now, setNow] = useState(() => Date.now());
  const { check, checking, askNow } = usePixStatus(purchaseId, onState);
  const overdue = now >= deadline;
  /* Prazo vencido há mais de um minuto e o servidor ainda não respondeu: não prende a pessoa na tela. */
  const gaveUp = now >= deadline + GRACE_MS;

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  if (gaveUp) return <PixExpired onRestart={onRestart} unsure={check.failed || !check.at} ref={headingRef} />;

  return (
    <div className="sub-pix">
      <h2 className="sub-done__title" tabIndex={-1} ref={headingRef}>
        {overdue ? 'O prazo do Pix terminou.' : 'Pague com Pix para liberar a sua loja.'}
      </h2>

      {overdue ? (
        <p className="sub-done__lead">Estamos conferindo se o pagamento chegou no último minuto. Não pague este código agora.</p>
      ) : (
        <>
          <p className="sub-pixamount">
            <span>Valor</span>
            <strong>{formatBRL(pixAmount)}</strong>
          </p>
          <p className="sub-pix__deadline">
            Vale até {deadlineLabel(deadline)}. Faltam <strong className="sub-pix__count">{countdown(deadline - now)}</strong>
          </p>
          <div className={`sub-pix__pay${qrCodeImage ? '' : ' sub-pix__pay--code'}`}>
            {qrCodeImage ? (
              <figure className="sub-pix__qr">
                <img src={`data:image/png;base64,${qrCodeImage}`} alt="QR Code do Pix" width="220" height="220" />
                <figcaption>Aponte a câmera do app do banco.</figcaption>
              </figure>
            ) : null}
            <Copy payload={payload} />
          </div>
        </>
      )}

      <ul className="sub-progress" aria-label="Andamento do pagamento">
        <Progress state="done" title="Pix gerado" />
        <Progress state="active" title={overdue ? 'Conferindo o pagamento…' : 'Aguardando o seu pagamento…'}>
          <p className="sub-progress__text">
            {checking
              ? 'Conferindo com o banco agora…'
              : check.failed
                ? 'Não conseguimos conferir agora. Vamos tentar de novo sozinhos; se você já pagou, está tudo certo.'
                : `Conferimos sozinhos a cada poucos segundos${check.at ? `. Última vez às ${new Date(check.at).toLocaleTimeString('pt-BR')}` : ''}.`}
          </p>
        </Progress>
        <Progress state="todo" title="Loja liberada e código de ativação no e-mail" />
      </ul>

      <div className="sub-done__actions">
        <button type="button" className="btn btn--ghost" onClick={askNow} disabled={checking}>Já paguei, conferir agora</button>
        {overdue ? null : (
          <button type="button" className="sub__link sub-pix__change" onClick={onRestart}>Mudar o plano ou pagar de outro jeito</button>
        )}
      </div>
      <p className="sub-done__note">Pode fechar esta página depois de pagar: a liberação acontece do mesmo jeito, e o código de ativação chega no e-mail que você informou.</p>
    </div>
  );
});

/** Pix vencido sem pagamento. `unsure`: o prazo passou, mas não deu para conferir com o servidor. */
export const PixExpired = forwardRef(function PixExpired({ onRestart, unsure = false }, headingRef) {
  return (
    <div className="sub-pix">
      <h2 className="sub-done__title" tabIndex={-1} ref={headingRef}>Este Pix venceu.</h2>
      <p className="sub-done__lead">
        {unsure
          ? 'O prazo terminou e não conseguimos conferir se o pagamento chegou. Se você não pagou, é só fazer um novo pedido.'
          : 'O pagamento não chegou no prazo e nenhuma assinatura foi criada. É só fazer um novo pedido.'}
      </p>
      <div className="sub-done__actions">
        <button type="button" className="btn btn--primary" onClick={onRestart}>Fazer um novo pedido</button>
      </div>
      <p className="sub-done__note">
        Pagou no último minuto? Aguarde alguns minutos: o código de ativação chega no e-mail. Se não chegar, não faça outro pedido,{' '}
        <a className="inline-link" href={createWhatsAppLink(WHATSAPP_MESSAGES.pixExpired)} {...whatsappLinkProps}>
          fale com a gente
        </a>
        .
      </p>
    </div>
  );
});

export default PixPayment;
