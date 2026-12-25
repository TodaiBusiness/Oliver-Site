import { Link } from 'react-router-dom';
import { CANCEL_NOTE, INSTALL_NOTE, INSTALL_NOTE_SEPARATE, PLAN, formatBRL, monthlyPrice } from '../../../shared/plan.js';
import { BRAND_LABEL, cardBrand, formatDueDate, nextDueDate } from '../../../shared/billing.js';
import AnimatedPrice from './AnimatedPrice.jsx';
import { chargesOf, hasOffer, laterPrice, plural } from './offer.js';

const same = (a, b) => Math.abs(a - b) < 0.005;

const Row = ({ label, strong, sub, children }) => (
  <div className={strong ? 'is-strong' : sub ? 'is-sub' : undefined}><dt>{label}</dt><dd>{children}</dd></div>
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
  const charges = quote && !unknown ? chargesOf(quote, billingDay) : null;
  /* Com a oferta do servidor, a data só vale se a cotação for do dia escolhido. */
  const date = !billingDay || (offer && quote.billingDay !== billingDay) ? null : (quote?.nextDueDate ?? nextDueDate(billingDay));
  /* API antiga não manda `installAmount`: não cobra a instalação junto. */
  const installNote = charges?.negotiated
    ? 'A instalação tem o valor combinado com você e é paga uma única vez, junto com a primeira cobrança.'
    : quote && quote.installAmount === undefined ? INSTALL_NOTE_SEPARATE : INSTALL_NOTE;

  return (
    <aside className={`sub-summary${quoting ? ' is-loading' : ''}`} aria-label="Resumo da assinatura" aria-busy={quoting}>
      <p className="sub-summary__plan">
        {PLAN.name}
        {charges?.yearly ? ' · anual' : ''}
      </p>
      <p className="sub-summary__price">
        <AnimatedPrice value={charges?.yearly ? charges.next.amount : total} className="sub-summary__value" />
        <span>{charges?.yearly ? 'por ano' : 'por mês'}</span>
      </p>
      {charges?.savings > 0 ? <p className="sub-badge">Economia de {formatBRL(charges.savings)} por ano</p> : null}

      <dl className="sub-summary__list">
        <Items devices={devices} extra={extra} monthly={total} addons={addons} />
        {charges?.yearly ? <Row label="Mensalidade cheia">{formatBRL(total)}</Row> : null}
      </dl>
      {charges ? (
        <dl className="sub-summary__list">
          <Row label="Hoje" strong>{formatBRL(charges.today)}</Row>
          {charges.install > 0 || charges.negotiated ? (
            <>
              <Row label={charges.yearly ? 'Primeiro ano' : 'Mensalidade'} sub>{formatBRL(charges.first)}</Row>
              <Row label={charges.negotiated ? 'Instalação com valor combinado (uma vez)' : 'Instalação (uma vez)'} sub>
                {formatBRL(charges.install)}
              </Row>
            </>
          ) : null}
          <Row label={date ? <>Depois,<span className="sub-summary__when">a partir de {formatDueDate(date)}</span></> : 'Depois'} strong>
            {laterPrice(charges.next.amount, charges.yearly)}
          </Row>
          <Row label="Vencimento">{charges.yearly ? 'uma vez por ano' : billingDay ? `todo dia ${billingDay}` : 'a escolher'}</Row>
          <Row label="Pagamento">{method === 'pix' ? 'Pix' : last4 ? `${brand ? BRAND_LABEL[brand] : 'Cartão'} final ${last4}` : 'Cartão'}</Row>
        </dl>
      ) : (
        <dl className="sub-summary__list"><Row label="Hoje" strong>a confirmar</Row></dl>
      )}
      <p className="sub-est sub-summary__est">{!quoting && quote?.estimated ? 'valor estimado' : ''}</p>
      <p className="sub-summary__install">{installNote}</p>
      <p className="sub-summary__legal">
        {CANCEL_NOTE} Detalhes nos <Link to="/termos">termos de uso</Link>.
      </p>
      <p className="sub-summary__legal">
        {charges?.yearly ? '' : 'Em meses curtos, a cobrança é no último dia do mês. '}O valor final é calculado pelo servidor na hora da cobrança.
      </p>
    </aside>
  );
}
