import { forwardRef } from 'react';
import { Link } from 'react-router-dom';
import { motion, useReducedMotion } from 'motion/react';
import { INSTALL_NOTE, TRIAL_INSTALL_NOTE, formatBRL } from '../../../shared/plan.js';
import { formatDueDate } from '../../../shared/billing.js';

/** Título, texto e linhas da confirmação, conforme o que aconteceu. */
export function successContent(result) {
  const { status, billingDay } = result;
  const yearly = result.cycle === 'yearly';
  const every = yearly ? 'uma vez por ano' : `todo dia ${billingDay}`;
  const later = yearly ? 'Renovação' : 'Depois';
  const card = result.cardLast4 ? { label: 'Cartão', value: `${result.cardBrand ?? ''} ****${result.cardLast4}`.trim() } : null;
  const price = { label: yearly ? 'Valor anual' : 'Valor mensal', value: formatBRL(result.amount) };

  if (status === 'trial') {
    const firstCharge = result.firstChargeDate ?? result.nextDueDate;
    return {
      title: 'Seu teste grátis começou.',
      lead: `Nada foi cobrado hoje. A primeira cobrança é em ${formatDueDate(firstCharge)}, no cartão que você cadastrou. O código de ativação e o link do instalador seguem para o seu e-mail.`,
      rows: [
        card,
        { label: 'Cobrado hoje', value: formatBRL(0) },
        { label: 'Teste grátis até', value: formatDueDate(result.trialEndsOn ?? firstCharge) },
        { label: 'Primeira cobrança', value: formatDueDate(firstCharge) },
        { label: later, value: every },
        price,
      ],
      note: 'Se não quiser continuar, cancele antes da primeira cobrança pelo WhatsApp e você não paga a assinatura.',
    };
  }

  if (status === 'paid') {
    return {
      title: 'Pagamento confirmado.',
      lead: 'Recebemos o seu Pix e a assinatura está ativa. O código de ativação e o link do instalador seguem para o seu e-mail.',
      rows: [
        { label: 'Pago hoje, no Pix', value: formatBRL(result.pixAmount) },
        result.nextDueDate ? { label: 'Próximo vencimento', value: formatDueDate(result.nextDueDate) } : null,
        { label: later, value: every },
        price,
      ],
      note: null,
    };
  }

  const pending = status === 'pending';
  const period = yearly ? 'o primeiro ano' : 'a primeira mensalidade';
  return {
    title: pending ? 'Assinatura recebida.' : 'Assinatura ativa.',
    lead: pending
      ? 'Estamos aguardando a confirmação do cartão. Assim que confirmar, enviamos o código de ativação por e-mail.'
      : result.chargedToday
        ? `Cobramos hoje ${period} e depois ${every}. O código de ativação e o link do instalador seguem para o seu e-mail.`
        : 'Tudo certo. O código de ativação e o link do instalador seguem para o seu e-mail.',
    rows: [
      card,
      result.chargedToday ? { label: 'Cobrado hoje', value: formatBRL(result.firstChargeAmount ?? result.amount) } : null,
      { label: yearly ? later : 'Vencimento seguinte', value: every },
      { label: 'Próximo vencimento', value: formatDueDate(result.nextDueDate) },
      price,
    ],
    note: yearly ? null : 'Em meses curtos, cobramos no último dia do mês.',
  };
}

/** Marca de feito que se desenha ao aparecer. */
export function DoneMark() {
  const reduce = useReducedMotion();
  const draw = (delay) => ({
    initial: reduce ? false : { pathLength: 0, opacity: 0 },
    animate: { pathLength: 1, opacity: 1 },
    transition: reduce ? { duration: 0 } : { duration: 0.6, delay, ease: [0.22, 1, 0.36, 1] },
  });
  return (
    <svg className="sub-done__mark" viewBox="0 0 64 64" width="84" height="84" aria-hidden="true" fill="none" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round">
      <motion.circle cx="32" cy="32" r="28" className="sub-done__circle" {...draw(0)} />
      <motion.path d="M20 33l8 8 16-17" className="sub-done__check" {...draw(0.45)} />
    </svg>
  );
}

const Success = forwardRef(function Success({ result }, headingRef) {
  const reduce = useReducedMotion();
  const { title, lead, rows, note } = successContent(result);

  return (
    <div className="sub-done">
      <DoneMark />

      <motion.div
        initial={reduce ? false : { opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={reduce ? { duration: 0 } : { duration: 0.45, delay: 0.7 }}
      >
        <h2 className="sub-done__title" tabIndex={-1} ref={headingRef}>{title}</h2>
        <p className="sub-done__lead">{lead}</p>

        <dl className="sub-done__list">
          {rows.filter(Boolean).map((row) => (
            <div key={row.label}><dt>{row.label}</dt><dd>{row.value}</dd></div>
          ))}
        </dl>

        {note ? <p className="sub-done__note">{note}</p> : null}

        <p className="sub-done__note">{result.status === 'trial' ? TRIAL_INSTALL_NOTE : INSTALL_NOTE}</p>

        <div className="sub-done__actions">
          <Link className="btn btn--primary" to="/baixar">Baixar o instalador</Link>
          <Link className="btn btn--ghost" to="/minha-licenca">Minha licença</Link>
        </div>
      </motion.div>
    </div>
  );
});

export default Success;
