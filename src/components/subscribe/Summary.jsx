import { Link } from 'react-router-dom';
import { CANCEL_NOTE, INSTALL_NOTE, PLAN, TRIAL_INSTALL_NOTE, formatBRL, monthlyPrice } from '../../../shared/plan.js';
import { BRAND_LABEL, cardBrand, formatDueDate, nextDueDate } from '../../../shared/billing.js';
import AnimatedPrice from './AnimatedPrice.jsx';
import { chargesOf, hasOffer, plural } from './offer.js';

const same = (a, b) => Math.abs(a - b) < 0.005;

const Row = ({ label, strong, children }) => (
  <div className={strong ? 'is-strong' : undefined}><dt>{label}</dt><dd>{children}</dd></div>
);

/** Plano, computadores e adicionais. Só abre a conta quando ela bate com a mensalidade do servidor. */
function Items({ devices, extra, monthly, addons }) {
  const extras = addons.reduce((sum, addon) => sum + addon.monthlyPrice, 0);
  const splits = same(monthlyPrice(devices) + extras, monthly);
  return (
    <>
      {splits ? (
        <>
          <Row label="Plano base (1 computador)">{formatBRL(PLAN.basePrice)}</Row>
          {extra ? <Row label={plural(extra, 'computador extra', 'computadores extras')}>{formatBRL(extra * PLAN.extraDevicePrice)}</Row> : null}
        </>
      ) : (
        <Row label={`Plano com ${plural(devices, 'computador', 'computadores')}`}>{formatBRL(Math.max(0, monthly - extras))}</Row>
      )}
      {addons.map((addon) => (
        <Row key={addon.kind} label={addon.name}>{formatBRL(addon.monthlyPrice)}</Row>
      ))}
    </>
  );
}

export default function Summary({ total, devices, billingDay, number, method = 'card', addons = [], quote, quoting, unknown = false }) {
  const extra = Math.max(0, devices - PLAN.includedDevices);
  const brand = cardBrand(number);
  const last4 = number.length >= 4 ? number.slice(-4) : null;
  const offer = hasOffer(quote);
  /* `unknown`: o servidor não confirmou esta escolha; nenhum valor de cobrança é mostrado como certo. */
  const charges = offer && !unknown ? chargesOf(quote, billingDay) : null;
  const known = billingDay && (!offer || quote.billingDay === billingDay);

  return (
    <aside className={`sub-summary${quoting ? ' is-loading' : ''}`} aria-label="Resumo da assinatura" aria-busy={quoting}>
      <p className="sub-summary__plan">
        {PLAN.name}
        {charges?.yearly ? ' · anual' : ''}
      </p>
      <p className="sub-summary__price">
        <AnimatedPrice value={charges?.yearly ? charges.amount : total} className="sub-summary__value" />
        <span>{charges?.yearly ? 'por ano' : 'por mês'}</span>
      </p>
      {charges?.trial ? <p className="sub-trial">{plural(charges.trial, 'dia grátis', 'dias grátis')} para testar</p> : null}
      {charges?.savings > 0 ? <p className="sub-trial">Economia de {formatBRL(charges.savings)} por ano</p> : null}

      {offer ? (
        <>
          <dl className="sub-summary__list">
            <Items devices={devices} extra={extra} monthly={total} addons={addons} />
            {charges?.yearly ? <Row label="Mensalidade cheia">{formatBRL(total)}</Row> : null}
          </dl>
          {charges ? (
            <dl className="sub-summary__list">
              <Row label="Cobrado hoje" strong>{formatBRL(charges.today)}</Row>
              <Row label={`${charges.trial ? 'Primeira cobrança' : 'Próxima cobrança'} (${known ? formatDueDate(charges.next.date) : 'dia a escolher'})`}>
                {formatBRL(charges.next.amount)}
              </Row>
              <Row label="Depois">{charges.yearly ? 'uma vez por ano' : billingDay ? `todo dia ${billingDay}` : 'todo mês'}</Row>
              <Row label="Pagamento">{method === 'pix' ? 'Pix' : last4 ? `${brand ? BRAND_LABEL[brand] : 'Cartão'} final ${last4}` : 'Cartão'}</Row>
            </dl>
          ) : (
            <dl className="sub-summary__list"><Row label="Cobrado hoje" strong>a confirmar</Row></dl>
          )}
          <dl className="sub-summary__list">
            <Row label={charges?.trial ? 'Instalação (só se continuar)' : 'Instalação (uma vez, à parte)'}>a partir de {formatBRL(PLAN.installPrice)}</Row>
          </dl>
        </>
      ) : (
        <dl className="sub-summary__list">
          <Row label="Plano base (1 computador)">{formatBRL(PLAN.basePrice)}</Row>
          <Row label={plural(extra, 'computador extra', 'computadores extras')}>{formatBRL(extra * PLAN.extraDevicePrice)}</Row>
          <Row label="Cobrado hoje">{formatBRL(quote?.firstChargeAmount ?? total)}</Row>
          <Row label="Depois, todo mês">{billingDay ? `dia ${billingDay}` : 'a escolher'}</Row>
          <Row label="Próximo vencimento">{billingDay ? formatDueDate(quote?.nextDueDate ?? nextDueDate(billingDay)) : 'a escolher'}</Row>
          <Row label="Instalação (uma vez, à parte)">a partir de {formatBRL(PLAN.installPrice)}</Row>
          {last4 ? <Row label={brand ? BRAND_LABEL[brand] : 'Cartão'}>final {last4}</Row> : null}
        </dl>
      )}
      <p className="sub-est sub-summary__est">{!quoting && quote?.estimated ? 'valor estimado' : ''}</p>
      <p className="sub-summary__install">
        {charges?.trial ? TRIAL_INSTALL_NOTE : INSTALL_NOTE}
      </p>
      <p className="sub-summary__legal">
        {CANCEL_NOTE} Detalhes nos <Link to="/termos">termos de uso</Link>.
      </p>
      <p className="sub-summary__legal">
        {offer
          ? `${charges?.yearly ? '' : 'Em meses curtos, a cobrança é no último dia do mês. '}O valor final é calculado pelo servidor na hora da cobrança.`
          : 'Cobramos hoje a primeira mensalidade. A segunda vem só depois de completar 1 mês, no dia escolhido (em meses curtos, no último dia do mês). O valor final é calculado pelo servidor na hora da cobrança.'}
      </p>
    </aside>
  );
}
