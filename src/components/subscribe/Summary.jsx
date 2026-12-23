import { INSTALL_NOTE, PLAN, formatBRL } from '../../../shared/plan.js';
import { BRAND_LABEL, cardBrand, formatDueDate, nextDueDate } from '../../../shared/billing.js';
import AnimatedPrice from './AnimatedPrice.jsx';

export default function Summary({ total, devices, billingDay, number, quote, quoting }) {
  const extra = Math.max(0, devices - PLAN.includedDevices);
  const due = billingDay ? formatDueDate(quote?.nextDueDate ?? nextDueDate(billingDay)) : 'a escolher';
  const charged = quote?.firstChargeAmount ?? total;
  const brand = cardBrand(number);
  const last4 = number.length >= 4 ? number.slice(-4) : null;

  return (
    <aside className={`sub-summary${quoting ? ' is-loading' : ''}`} aria-label="Resumo da assinatura" aria-busy={quoting}>
      <p className="sub-summary__plan">{PLAN.name}</p>
      <p className="sub-summary__price">
        <AnimatedPrice value={total} className="sub-summary__value" />
        <span>por mês</span>
      </p>
      <dl className="sub-summary__list">
        <div><dt>Plano base (1 computador)</dt><dd>{formatBRL(PLAN.basePrice)}</dd></div>
        <div><dt>{extra} {extra === 1 ? 'computador extra' : 'computadores extras'}</dt><dd>{formatBRL(extra * PLAN.extraDevicePrice)}</dd></div>
        <div><dt>Cobrado hoje</dt><dd>{formatBRL(charged)}</dd></div>
        <div><dt>Depois, todo mês</dt><dd>{billingDay ? `dia ${billingDay}` : 'a escolher'}</dd></div>
        <div><dt>Próximo vencimento</dt><dd>{due}</dd></div>
        <div><dt>Instalação (uma vez, à parte)</dt><dd>a partir de {formatBRL(PLAN.installPrice)}</dd></div>
        {last4 ? <div><dt>{brand ? BRAND_LABEL[brand] : 'Cartão'}</dt><dd>final {last4}</dd></div> : null}
      </dl>
      <p className="sub-est sub-summary__est">{!quoting && quote?.estimated ? 'valor estimado' : ''}</p>
      <p className="sub-summary__install">{INSTALL_NOTE}</p>
      <p className="sub-summary__legal">
        Cobramos hoje a primeira mensalidade. A segunda vem só depois de completar 1 mês, no dia escolhido (em meses curtos, no último dia do mês). O valor final é calculado pelo servidor na hora da cobrança.
      </p>
    </aside>
  );
}
