import { formatBRL } from '../../../shared/plan.js';
import { methodsFor } from '../../../shared/subscription.js';
import { reais } from '../../utils/money.js';
import { cyclePrices, plural } from './offer.js';

function Option({ name, value, checked, onChange, title, detail, tag }) {
  return (
    <label className={`sub-opt${checked ? ' is-selected' : ''}`}>
      <input type="radio" name={name} value={value} checked={checked} onChange={() => onChange(value)} className="sub-day__input" />
      <span className="sub-opt__title">
        {title}
        {tag ? <span className="sub-opt__tag">{tag}</span> : null}
      </span>
      <span className="sub-opt__detail">{detail}</span>
    </label>
  );
}

/** Mensal ou anual e cartão ou Pix: só o que o servidor disser que está à venda. */
export default function PlanOptions({ offer, quote, ready, monthly, cycle, method, noTrial, onCycle, onMethod }) {
  const { options } = offer;
  const methods = methodsFor(options, cycle);
  const prices = options.yearly ? cyclePrices({ quote, ready, offer, monthly }) : null;
  const trialDays = noTrial ? 0 : options.trialDays;

  return (
    <>
      {prices ? (
        <fieldset className="sub-day__fieldset">
          <legend className="sub-legend">Plano</legend>
          <div className="sub-opts">
            <Option name="cycle" value="monthly" checked={cycle === 'monthly'} onChange={onCycle} title="Mensal" detail={`${formatBRL(prices.monthly)} por mês`} />
            <Option
              name="cycle"
              value="yearly"
              checked={cycle === 'yearly'}
              onChange={onCycle}
              title="Anual"
              tag={prices.savings > 0 ? `Economize ${reais(prices.savings)}` : null}
              detail={`${formatBRL(prices.yearly)} por ano: paga ${plural(prices.paid, 'mês', 'meses')}, usa 12`}
            />
          </div>
        </fieldset>
      ) : null}

      {methods.length > 1 ? (
        <fieldset className="sub-day__fieldset">
          <legend className="sub-legend">Forma de pagamento</legend>
          <div className="sub-opts">
            <Option
              name="method"
              value="card"
              checked={method === 'card'}
              onChange={onMethod}
              title="Cartão de crédito"
              tag={trialDays > 0 ? `${plural(trialDays, 'dia grátis', 'dias grátis')}` : null}
              detail="Cobrança automática no vencimento."
            />
            <Option
              name="method"
              value="pix"
              checked={method === 'pix'}
              onChange={onMethod}
              title="Pix"
              detail={`${trialDays > 0 ? 'Sem teste grátis: você paga hoje. ' : 'Você paga hoje. '}As próximas também são pagas por Pix.`}
            />
          </div>
        </fieldset>
      ) : null}
    </>
  );
}
