import { Link } from 'react-router-dom';
import Icon from '../components/Icon.jsx';
import PageHero from '../components/PageHero.jsx';
import Pricing from '../sections/Pricing.jsx';
import FinalCta from '../sections/FinalCta.jsx';
import Faq from '../components/Faq.jsx';
import { SERVICES } from '../data/services.js';
import { CANCEL_NOTE, PLAN } from '../../shared/plan.js';
import useOffer from '../hooks/useOffer.js';
import { reais } from '../utils/money.js';

const SERVICES_FAQ = [
  {
    q: 'Por que landing page, site e sistema não têm preço na tela?',
    a: 'Porque o valor depende do que você precisa: quantidade de telas, textos, integrações e regras. Preferimos entender o projeto e mandar uma proposta por escrito a chutar um número.',
  },
  {
    q: 'A proposta tem custo?',
    a: 'Não. Você conta a ideia, recebe a proposta e só segue se aprovar.',
  },
];

/** Dúvidas sobre o TODAI. Teste, anual e Pix só entram quando o servidor diz que estão valendo. */
export function systemFaq(offer) {
  return [
    {
      q: 'O TODAI também é sob orçamento?',
      a: `Não. A mensalidade parte de ${reais(offer?.monthly ?? PLAN.basePrice)} com ${PLAN.includedDevices} computador, mais ${reais(PLAN.extraDevicePrice)} por computador a mais, e dá para ver o total na hora da compra. A instalação parte de ${reais(PLAN.installPrice)} e varia com o número de computadores; para pacotes grandes fazemos preço especial.`,
    },
    offer?.trialDays > 0 && {
      q: 'Como funciona o teste grátis?',
      a: `Você cadastra o cartão e usa ${offer.trialDays} dias sem pagar a assinatura. A primeira cobrança é no dia que você escolher, depois do teste, e a data aparece antes de confirmar. Se cancelar durante o teste, a assinatura não é cobrada. No teste a instalação não é cobrada: você mesmo instala. Ela só é cobrada, à parte, se você continuar. Vale uma vez por CPF ou CNPJ.`,
    },
    offer?.yearly && {
      q: 'Vale a pena o plano anual?',
      a: `Você paga ${offer.yearly.paid} meses de uma vez e usa 12. Com 1 computador, são ${reais(offer.yearly.savings)} de economia por ano. A tela de assinatura mostra a conta com os computadores e os adicionais da sua loja.`,
    },
    offer?.pix && {
      q: 'Posso pagar com Pix?',
      a: `Sim${offer.pixYearlyOnly ? ', no plano anual' : ''}. A tela mostra o QR Code e o código copia e cola, e a loja é liberada quando o pagamento cai.${offer.trialDays > 0 ? ' O teste grátis é só para quem cadastra cartão.' : ''}`,
    },
    { q: 'Posso cancelar quando quiser?', a: `${CANCEL_NOTE}${offer?.yearly ? ' Vale para o plano mensal e para o anual.' : ''}` },
    {
      q: 'Meu cartão venceu. Como eu troco?',
      a: 'Peça o link de troca pelo WhatsApp. Você digita o cartão novo na página do link e as próximas cobranças passam para ele. Se houver uma cobrança em aberto, ela é paga na troca, uma única vez, e o valor aparece antes de confirmar.',
    },
  ].filter(Boolean);
}

/** Preços: o TODAI tem valor público; os serviços são sob orçamento. */
export default function Precos() {
  const offer = useOffer();
  return (
    <>
      <PageHero
        title="Preço claro onde dá, orçamento onde precisa."
        lead="O sistema TODAI tem valor de tabela. Landing pages, sites e sistemas sob medida variam com o projeto, então saem em proposta."
      />

      <Pricing />

      <section className="section" aria-labelledby="orcamento-title">
        <div className="container">
          <div className="section-head section-head--row">
            <h2 className="section-head__title" id="orcamento-title">
              Serviços sob orçamento
            </h2>
            <p className="section-head__text">
              O que mais pesa no valor de cada um:
            </p>
          </div>

          <ul className="quote-list">
            {SERVICES.map((service) => (
              <li className="quote-list__item" key={service.slug}>
                <div>
                  <h3 className="quote-list__name">{service.plural}</h3>
                  <p className="quote-list__tag">Sob orçamento</p>
                </div>
                <ul className="ticks">
                  {service.pricingFactors.map((factor) => (
                    <li key={factor}>
                      <Icon name="check" size={16} />
                      {factor}
                    </li>
                  ))}
                </ul>
                <Link className="inline-link" to={service.to}>
                  Ver {service.plural.toLowerCase()}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="section section--stack" aria-labelledby="preco-faq">
        <div className="container split">
          <h2 className="section-head__title" id="preco-faq">
            Dúvidas sobre preço
          </h2>
          <Faq items={[...systemFaq(offer), ...SERVICES_FAQ]} />
        </div>
      </section>

      <FinalCta origin="precos" title="Quer saber quanto custa o seu projeto?" text="Conte o que precisa e enviamos a proposta." />
    </>
  );
}
