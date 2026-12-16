import { Link } from 'react-router-dom';
import Icon from '../components/Icon.jsx';
import ThemedShot from '../components/ThemedShot.jsx';
import { PLAN } from '../../shared/plan.js';
import { reais } from '../utils/money.js';
import { WHATSAPP_MESSAGES } from '../data/company.js';
import { createWhatsAppLink, whatsappLinkProps } from '../utils/contact.js';
import { EVENTS, track } from '../utils/analytics.js';

/**
 * Abertura da home: dois caminhos com o mesmo peso, a loja (TODAI) e o
 * projeto sob medida. As linhas do título sobem de trás de uma máscara e a
 * tela do PDV se abre da esquerda para a direita, com o celular do app Todai
 * Equipe entrando por cima. Acontece uma vez, na chegada.
 */
export default function Hero() {
  return (
    <section className="hero" id="inicio">
      <div className="container hero__inner">
        <div className="hero__content">
          <p className="hero__eyebrow">
            <span className="hero__dot" aria-hidden="true" />
            Software para empresas
          </p>

          <h1 className="hero__title">
            <span className="hero__line">
              <span style={{ '--l': 0 }}>Sistema pronto para a sua loja.</span>
            </span>
            <span className="hero__line">
              <span className="hero__accent" style={{ '--l': 1 }}>
                Ou feito sob medida.
              </span>
            </span>
          </h1>

          <p className="hero__text">
            Temos o TODAI, que cuida do caixa, do estoque e das comandas, com o app Todai Equipe no celular. E
            criamos landing pages, sites e sistemas para o que ele não cobre.
          </p>

          <div className="hero__actions">
            <div className="hero__paths">
              <Link
                className="hero-path hero-path--store"
                to="/sistema"
                onClick={() => track(EVENTS.HERO_CTA_CLICK, { cta: 'sistema' })}
              >
                <span className="hero-path__kicker">Tem loja?</span>
                <span className="hero-path__title">TODAI: caixa, estoque e comandas</span>
                <span className="hero-path__text">
                  Instalação a partir de <strong>{reais(PLAN.installPrice)}</strong> · mensalidade a partir de{' '}
                  <strong>{reais(PLAN.basePrice)}</strong>
                </span>
                <span className="hero-path__go">
                  Conhecer o TODAI
                  <Icon name="arrowRight" size={16} className="btn__icon" />
                </span>
              </Link>

              <Link
                className="hero-path"
                to="/contato"
                onClick={() => track(EVENTS.HERO_CTA_CLICK, { cta: 'orcamento' })}
              >
                <span className="hero-path__kicker">Tem um projeto?</span>
                <span className="hero-path__title">Landing page, site ou sistema</span>
                <span className="hero-path__text">Proposta por escrito antes de começar.</span>
                <span className="hero-path__go">
                  Pedir orçamento
                  <Icon name="arrowRight" size={16} className="btn__icon" />
                </span>
              </Link>
            </div>

            <a
              className="hero__whats"
              href={createWhatsAppLink(WHATSAPP_MESSAGES.default)}
              onClick={() => {
                track(EVENTS.HERO_CTA_CLICK, { cta: 'whatsapp' });
                track(EVENTS.WHATSAPP_CLICKED, { origin: 'hero' });
              }}
              {...whatsappLinkProps}
            >
              <Icon name="whatsapp" size={17} />
              Tirar dúvidas no WhatsApp
            </a>
          </div>
        </div>

        {/* Telas reais (dados de exemplo), no tema que o visitante escolheu: o
            PDV no computador e o app Todai Equipe no celular, por cima. */}
        <div className="hero__visual">
          <figure className="tour__frame hero__screen">
            {['escuro', 'claro'].map((theme) => (
              <img
                key={theme}
                className={`tour__shot shot-${theme}`}
                src={`/sistema/comandas-${theme}.webp`}
                alt="Tela de comandas do TODAI, com a lista de comandas abertas e os itens da comanda selecionada."
                width="1366"
                height="768"
                fetchPriority="high"
                decoding="async"
              />
            ))}
          </figure>

          <div className="hero__phone">
            <ThemedShot
              base="/celular/comanda"
              alt="App Todai Equipe no celular, com a comanda da mesa 12 pronta para enviar à cozinha."
              width={540}
              height={1099}
              loading="eager"
            />
          </div>

          <p className="hero__chip" aria-hidden="true">
            <span className="hero__dot" />
            Pedido da mesa 12 chegou no caixa
          </p>
        </div>
      </div>
    </section>
  );
}
