import { forwardRef } from 'react';
import { Link } from 'react-router-dom';
import { motion, useReducedMotion } from 'motion/react';
import { INSTALL_DONE_NOTE, INSTALL_NOTE_SEPARATE, formatBRL } from '../../../shared/plan.js';
import { formatDueDate } from '../../../shared/billing.js';
import { createWhatsAppLink, whatsappLinkProps } from '../../utils/contact.js';
import { WHATSAPP_MESSAGES } from '../../data/company.js';
import { laterPrice } from './offer.js';

/** Título, texto e linhas da confirmação, conforme o que aconteceu. */
export function successContent(result) {
  const { status, billingDay, nextDueDate } = result;
  const yearly = result.cycle === 'yearly';
  const every = yearly ? 'uma vez por ano' : `todo dia ${billingDay}`;
  const install = result.installAmount ?? 0;
  const card = result.cardLast4 ? { label: 'Cartão', value: `${result.cardBrand ?? ''} ****${result.cardLast4}`.trim() } : null;
  /* O total de hoje e, quando há instalação, do que ele é feito. */
  const today = (label, total) => [
    { label, value: formatBRL(total) },
    ...(install > 0
      ? [
          { label: yearly ? 'Primeiro ano' : 'Mensalidade', value: formatBRL(total - install), sub: true },
          { label: 'Instalação (uma vez)', value: formatBRL(install), sub: true },
        ]
      : []),
  ];
  const later = {
    label: nextDueDate ? `Depois, a partir de ${formatDueDate(nextDueDate)}` : 'Depois',
    value: laterPrice(result.amount, yearly),
  };
  const due = { label: yearly ? 'Renovação' : 'Vencimento', value: every };

  if (status === 'paid') {
    return {
      title: 'Pagamento confirmado.',
      lead: 'Recebemos o seu Pix e a assinatura está ativa. O código de ativação e o link do instalador seguem para o seu e-mail.',
      rows: [...today('Pago hoje, no Pix', result.pixAmount), later, due],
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
        ? `Cobramos hoje ${period}${install > 0 ? ' e a instalação' : ''}, e depois ${every}. O código de ativação e o link do instalador seguem para o seu e-mail.`
        : 'Tudo certo. O código de ativação e o link do instalador seguem para o seu e-mail.',
    rows: [
      card,
      ...(result.chargedToday || pending ? today('Hoje', result.firstChargeAmount ?? result.amount + install) : []),
      later,
      due,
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
            <div key={row.label} className={row.sub ? 'is-sub' : undefined}><dt>{row.label}</dt><dd>{row.value}</dd></div>
          ))}
        </dl>

        {note ? <p className="sub-done__note">{note}</p> : null}

        {result.installAmount > 0 ? (
          <p className="sub-done__note">
            {INSTALL_DONE_NOTE}{' '}
            <a className="inline-link" href={createWhatsAppLink(WHATSAPP_MESSAGES.contact)} {...whatsappLinkProps}>Abrir o WhatsApp</a>
          </p>
        ) : (
          <p className="sub-done__note">{INSTALL_NOTE_SEPARATE}</p>
        )}

        <div className="sub-done__actions">
          <Link className="btn btn--primary" to="/baixar">Baixar o instalador</Link>
          <Link className="btn btn--ghost" to="/minha-licenca">Minha licença</Link>
        </div>
      </motion.div>
    </div>
  );
});

export default Success;
