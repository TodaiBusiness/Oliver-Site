import { motion, useReducedMotion } from 'motion/react';
import { BILLING_DAYS, formatDueDate, isShortMonthDue, nextDueDate } from '../../../shared/billing.js';
import { formatBRL } from '../../../shared/plan.js';
import MiniCalendar from './MiniCalendar.jsx';
import { chargesOf, chargeText, hasOffer } from './offer.js';

export default function StepDay({ billingDay, onChange, error, total, quote, quoting, unknown = false, children }) {
  const reduce = useReducedMotion();
  const offer = hasOffer(quote);
  const charges = offer ? chargesOf(quote, billingDay) : null;
  /* Com teste, o calendário marca a primeira cobrança; sem, a próxima depois da de hoje. */
  const checking = offer && billingDay && (unknown || quote.billingDay !== billingDay);
  const due = billingDay && !checking ? (charges?.next.date ?? quote?.nextDueDate ?? nextDueDate(billingDay)) : null;
  const charged = quote?.firstChargeAmount ?? total;
  const short = due ? isShortMonthDue(billingDay, due) : false;

  return (
    <div className="sub-day">
      {children}
      <fieldset className="sub-day__fieldset">
        <legend className="sub-legend">{charges?.trial ? 'Dia da cobrança, depois do teste' : 'Dia do vencimento'}</legend>
        <div className="sub-day__cards">
          {BILLING_DAYS.map((day) => {
            const selected = billingDay === day;
            return (
              <label key={day} className={`sub-day__card${selected ? ' is-selected' : ''}`}>
                <input
                  type="radio"
                  name="billingDay"
                  value={day}
                  checked={selected}
                  onChange={() => onChange(day)}
                  className="sub-day__input"
                />
                {selected ? (
                  <motion.span
                    layoutId="sub-day-ring"
                    className="sub-day__ring"
                    transition={reduce ? { duration: 0 } : { type: 'spring', stiffness: 420, damping: 32 }}
                  />
                ) : null}
                <span className="sub-day__label">{charges?.yearly ? 'Dia' : 'Todo dia'}</span>
                <span className="sub-day__num">{day}</span>
                {/* No teste e no anual a data depende da cotação: aparece no calendário, depois da escolha. */}
                {charges?.trial || charges?.yearly ? null : (
                  <span className="sub-day__next">próximo: {formatDueDate(nextDueDate(day))}</span>
                )}
              </label>
            );
          })}
        </div>
        {error ? <p className="field__error" role="alert">{error}</p> : null}
      </fieldset>

      <div className="sub-day__preview" aria-live="polite">
        {due ? (
          <>
            <MiniCalendar dueDate={due} />
            <p className={`sub-day__due${quoting ? ' is-loading' : ''}`} aria-busy={quoting}>
              {offer ? (
                chargeText(quote, billingDay)
              ) : (
                <>
                  Cobramos hoje a primeira mensalidade ({formatBRL(charged)}). A segunda vem só depois de completar 1 mês, e daí em diante todo dia {billingDay}.
                  {' '}Próxima cobrança: <strong>{formatDueDate(due)}</strong>
                  {short ? ' (último dia do mês)' : ''}.
                </>
              )}
              <span className="sub-est">{!quoting && quote?.estimated ? 'valor estimado' : ''}</span>
            </p>
          </>
        ) : (
          <p className="sub-day__hint">{checking ? (unknown ? 'As datas aparecem aqui quando o valor for confirmado.' : 'Conferindo as datas…') : charges?.trial ? 'Escolha o dia para ver a data da primeira cobrança.' : 'Escolha o dia das próximas mensalidades para ver o vencimento no calendário.'}</p>
        )}
        <p className="sub-day__note">{charges?.yearly ? 'Se cair em mês curto, cobramos no último dia do mês.' : 'Em meses curtos, cobramos no último dia do mês.'}</p>
      </div>
    </div>
  );
}
