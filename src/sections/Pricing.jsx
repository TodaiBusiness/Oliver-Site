import { Link } from 'react-router-dom';
import Icon from '../components/Icon.jsx';
import { PLAN } from '../../shared/plan.js';
import { reais } from '../utils/money.js';
import { ADDONS, PRODUCT } from '../data/product.js';
import { WHATSAPP_MESSAGES } from '../data/company.js';
import { createWhatsAppLink, whatsappLinkProps } from '../utils/contact.js';
import { EVENTS, track } from '../utils/analytics.js';

const INCLUDED = [
  'Estoque, comandas, caixa e relatórios inclusos',
  'Atualizações do sistema inclusas',
  'Suporte por WhatsApp',
];

/**
 * Preço do TODAI (home, /sistema e /precos): mensalidade por computador,
 * instalação a partir de um valor, pacotes, conversa para conhecer o sistema
 * e os adicionais. O valor cobrado no cartão é o que a API calcula.
 */
export default function Pricing() {
  return (
    <section className="section section--stack" id="preco" aria-labelledby="preco-title">
      <div className="container">
        <div className="section-head section-head--row">
          <h2 className="section-head__title" id="preco-title">
            Preço simples, sem surpresa.
          </h2>
          <p className="section-head__text">
            Você vê a mensalidade antes de assinar. A instalação a gente combina conforme o número de computadores
            da loja.
          </p>
        </div>

        <div className="plan">
          <div className="plan__card plan__card--main">
            <p className="buy__plan">{PLAN.name}</p>
            <p className="plan__price">
              <span className="plan__from">a partir de</span>
              <strong>{reais(PLAN.basePrice)}</strong>
              <span>/mês</span>
            </p>
            <p className="plan__note">
              Com {PLAN.includedDevices} computador incluído. Roda no {PRODUCT.platform}.
            </p>

            <dl className="pricing__rows">
              <div className="pricing__row">
                <dt>Cada computador a mais</dt>
                <dd>
                  <strong>+ {reais(PLAN.extraDevicePrice)}</strong>
                  <span>por mês</span>
                </dd>
              </div>
              <div className="pricing__row">
                <dt>Instalação</dt>
                <dd>
                  <strong>a partir de {reais(PLAN.installPrice)}</strong>
                  <span>uma vez, varia com o número de computadores</span>
                </dd>
              </div>
            </dl>

            <ul className="pricing__list">
              {INCLUDED.map((item) => (
                <li key={item}>
                  <Icon name="check" size={16} />
                  {item}
                </li>
              ))}
            </ul>

            <div className="plan__actions">
              <Link
                className="btn btn--primary"
                to="/assinar"
                onClick={() => track(EVENTS.HERO_CTA_CLICK, { cta: 'assinar', origin: 'preco' })}
              >
                Criar cadastro e assinar
                <Icon name="arrowRight" size={17} className="btn__icon" />
              </Link>
              <a
                className="btn btn--ghost"
                href={createWhatsAppLink(WHATSAPP_MESSAGES.quote)}
                onClick={() => track(EVENTS.WHATSAPP_CLICKED, { origin: 'preco' })}
                {...whatsappLinkProps}
              >
                <Icon name="whatsapp" size={17} />
                Pedir orçamento
              </a>
            </div>
            <p className="buy__legal">
              Prefere pagar pelo Mercado Pago? <Link to="/comprar">Compre pelo site</Link>.
            </p>
          </div>

          <div className="plan__side">
            <div className="plan__card">
              <h3 className="plan__title">Quer conhecer o sistema antes?</h3>
              <p className="plan__text">
                Agende uma conversa: mostramos o {PLAN.name} funcionando, tiramos as suas dúvidas e montamos o valor da
                sua loja.
              </p>
              <div className="plan__actions">
                <a
                  className="btn btn--primary btn--sm"
                  href={createWhatsAppLink(WHATSAPP_MESSAGES.demo)}
                  onClick={() => track(EVENTS.WHATSAPP_CLICKED, { origin: 'preco-conversa' })}
                  {...whatsappLinkProps}
                >
                  <Icon name="whatsapp" size={16} />
                  Agendar uma conversa
                </a>
                <Link className="btn btn--ghost btn--sm" to="/contato">
                  Outros contatos
                </Link>
              </div>
            </div>

            <div className="plan__card">
              <h3 className="plan__title">Várias lojas ou muitos computadores?</h3>
              <p className="plan__text">
                Dá para fechar um pacote com a instalação e as mensalidades, e fazemos preço especial para pacotes
                grandes.
              </p>
              <a
                className="inline-link plan__link"
                href={createWhatsAppLink(WHATSAPP_MESSAGES.pack)}
                onClick={() => track(EVENTS.WHATSAPP_CLICKED, { origin: 'preco-pacote' })}
                {...whatsappLinkProps}
              >
                Falar sobre um pacote
              </a>
            </div>
          </div>
        </div>

        <div className="addons">
          <div className="addons__head">
            <h3 className="plan__title">Adicionais</h3>
            <p className="plan__text">Contratados à parte, além da mensalidade.</p>
          </div>
          <ul className="addons__list">
            {ADDONS.map((addon) => (
              <li className="addons__item" key={addon.id}>
                <div>
                  <p className="addons__name">{addon.name}</p>
                  <p className="plan__text">{addon.text}</p>
                </div>
                <p className="addons__price">
                  {addon.from ? <span>a partir de</span> : null}
                  <strong>+ {reais(addon.price)}</strong>
                  <span>por mês</span>
                </p>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}
