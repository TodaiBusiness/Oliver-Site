import { formatBRL } from '../../../shared/plan.js';
import { formatDueDate } from '../../../shared/billing.js';
import { chargesOf, laterPrice, todayParts } from './offer.js';

/** Última etapa quando a pessoa escolhe Pix: o que vai acontecer ao gerar o código. */
export default function StepPix({ quote, quoting, billingDay }) {
  const charges = chargesOf(quote, billingDay);
  return (
    <div className="sub-form">
      <p className={`sub-pixamount${quoting ? ' is-loading' : ''}`} aria-busy={quoting}>
        <span>Você paga hoje, no Pix</span>
        <strong>{formatBRL(charges.today)}</strong>
        {charges.install > 0 ? <span>= {todayParts(charges)}</span> : null}
      </p>
      <ol className="sub-pixsteps">
        <li>Clique em “Gerar o Pix”. O QR Code e o código copia e cola aparecem aqui.</li>
        <li>Pague no app do seu banco, dentro do prazo mostrado na tela.</li>
        <li>Quando o pagamento cai, a loja é criada e o código de ativação segue para o seu e-mail.</li>
      </ol>
      <p className="sub-secure">Depois: {laterPrice(charges.next.amount, charges.yearly)} a partir de {formatDueDate(charges.next.date)}. Se você não pagar no prazo, o pedido é cancelado sozinho e nada fica em aberto.</p>
    </div>
  );
}
