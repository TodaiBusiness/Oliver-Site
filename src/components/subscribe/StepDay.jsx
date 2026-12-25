import { motion, useReducedMotion } from 'motion/react';
import { BILLING_DAYS, formatDueDate, nextDueDate } from '../../../shared/billing.js';
import MiniCalendar from './MiniCalendar.jsx';
import { chargeText, hasOffer } from './offer.js';

export default function StepDay({ billingDay, onChange, error, quote, quoting, unknown = false, children }) {
  const reduce = useReducedMotion();
  const offer = hasOffer(quote);
  const yearly = quote?.cycle === 'yearly';
  /* O calendário marca a próxima cobrança depois da de hoje. */
  const checking = offer && billingDay && (unknown || quote.billingDay !== billingDay);
  const due = billingDay && !checking ? (quote?.nextDueDate ?? nextDueDate(billingDay)) : null;

  return (
    <div className="sub-day">
      {children}
      <fieldset className="sub-day__fieldset">
        <legend className="sub-legend">Dia do vencimento</legend>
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
                <span className="sub-day__label">{yearly ? 'Dia' : 'Todo dia'}</span>
                <span className="sub-day__num">{day}</span>
                {/* No anual a data depende da cotação: aparece no calendário, depois da escolha. */}
                {yearly ? null : (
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
              {chargeText(quote, billingDay)}
              <span className="sub-est">{!quoting && quote?.estimated ? 'valor estimado' : ''}</span>
            </p>
          </>
        ) : (
          <p className="sub-day__hint">{checking ? (unknown ? 'As datas aparecem aqui quando o valor for confirmado.' : 'Conferindo as datas…') : 'Escolha o dia das próximas mensalidades para ver o vencimento no calendário.'}</p>
        )}
        <p className="sub-day__note">{yearly ? 'Se cair em mês curto, cobramos no último dia do mês.' : 'Em meses curtos, cobramos no último dia do mês.'}</p>
      </div>
    </div>
  );
}
