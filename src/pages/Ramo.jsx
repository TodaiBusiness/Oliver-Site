import { Link, useLocation } from 'react-router-dom';
import { INSTALL_NOTE, PLAN } from '../../shared/plan.js';
import { normalizeSeoPath } from '../../shared/seo.js';
import Faq from '../components/Faq.jsx';
import Icon from '../components/Icon.jsx';
import PageHero from '../components/PageHero.jsx';
import ThemedShot from '../components/ThemedShot.jsx';
import Depoimentos from '../sections/Depoimentos.jsx';
import { WHATSAPP_MESSAGES } from '../data/company.js';
import { RAMOS } from '../data/ramos.js';
import { createWhatsAppLink, whatsappLinkProps } from '../utils/contact.js';
import { EVENTS, track } from '../utils/analytics.js';
import { reais } from '../utils/money.js';

function TelaComputador({ tela }) {
  return (
    <figure className="tour__frame ramo__tela">
      <ThemedShot base={tela.base} alt={tela.alt} className="tour__shot" />
    </figure>
  );
}

function TelasCelular({ telas, legenda }) {
  return (
    <figure className="ramo__celulares">
      <div className="bento__phones">
        {telas.map((tela) => (
          <div className="bento__phone" key={tela.base}>
            <ThemedShot base={tela.base} alt={tela.alt} width={540} height={1099} />
          </div>
        ))}
      </div>
      <figcaption className="delivery__caption">{legenda}</figcaption>
    </figure>
  );
}

function Lista({ id, title, icon, items }) {
  return (
    <div>
      <h2 className="section-head__title" id={id}>
        {title}
      </h2>
      <ul className={`ticks${icon === 'close' ? ' ticks--dor' : ''}`}>
        {items.map((text) => (
          <li key={text}>
            <Icon name={icon} size={16} />
            {text}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Página do sistema para um ramo de loja (/sistema/<slug>). Todo o conteúdo vem de src/data/ramos.js. */
export default function Ramo() {
  const { pathname } = useLocation();
  const ramo = RAMOS.find((item) => item.to === normalizeSeoPath(pathname));
  const outros = RAMOS.filter((item) => item !== ramo);

  const computador = <TelaComputador tela={ramo.principal} />;
  const celulares = <TelasCelular telas={ramo.celulares} legenda={ramo.legendaCelular} />;

  const assinar = (origin) => (
    <Link
      className="btn btn--primary btn--lg"
      to="/assinar"
      onClick={() => track(EVENTS.HERO_CTA_CLICK, { cta: 'assinar', origin })}
    >
      Assinar o {PLAN.name}
      <Icon name="arrowRight" size={18} className="btn__icon" />
    </Link>
  );

  return (
    <>
      <PageHero title={ramo.title} lead={ramo.lead} aside={ramo.abreComCelular ? celulares : computador}>
        {assinar(`ramo-${ramo.slug}`)}
        <Link className="btn btn--ghost btn--lg" to="/sistema/pdv">
          Testar o PDV
        </Link>
      </PageHero>

      <section className="section" aria-label="O que muda no dia a dia">
        <div className="container split">
          <Lista id="dores" title="O que atrapalha hoje" icon="close" items={ramo.dores} />
          <Lista id="mudancas" title={`Com o ${PLAN.name}`} icon="check" items={ramo.mudancas} />
        </div>
      </section>

      <section className="section section--stack" aria-labelledby="funcoes">
        <div className="container">
          <div className="section-head section-head--row">
            <h2 className="section-head__title" id="funcoes">
              O que você vai usar.
            </h2>
            <p className="section-head__text">
              Telas reais, com dados de exemplo. Cada módulo aparece só quando você liga em Configurações.
            </p>
          </div>
          <div className={`ramo__uso${ramo.abreComCelular ? ' ramo__uso--tela' : ''}`}>
            {ramo.abreComCelular ? computador : celulares}
            <ul className="ramo__funcoes">
              {ramo.funcoes.map((funcao) => (
                <li key={funcao.title}>
                  <h3 className="flow__title">{funcao.title}</h3>
                  <p className="flow__text">{funcao.text}</p>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      <Depoimentos ramo={ramo.slug} />

      <section className="section" aria-labelledby="preco-ramo">
        <div className="container split">
          <div>
            <h2 className="section-head__title" id="preco-ramo">
              Quanto custa
            </h2>
            <p className="prose">
              Mensalidade a partir de <strong>{reais(PLAN.basePrice)}</strong> com {PLAN.includedDevices} computador incluído.
              Cada computador a mais soma <strong>{reais(PLAN.extraDevicePrice)}</strong>.
            </p>
            <p className="note">{INSTALL_NOTE}</p>
            <p className="also">
              <Link to="/precos">Ver todos os preços</Link>
            </p>
          </div>
          <div>
            <h2 className="section-head__title" id="duvidas">
              Dúvidas comuns
            </h2>
            <Faq items={ramo.faq} />
          </div>
        </div>
      </section>

      <section className="section" aria-labelledby="cta-ramo">
        <div className="container">
          <div className="cta-band">
            <div>
              <h2 className="cta-band__title" id="cta-ramo">
                Assine pelo site e combine a instalação com a gente.
              </h2>
              <p className="cta-band__text">Ficou com dúvida se serve para a sua loja? Pergunte antes de assinar.</p>
            </div>
            <div className="cta-band__actions">
              {assinar(`ramo-${ramo.slug}-fim`)}
              <a
                className="btn btn--ghost btn--lg"
                href={createWhatsAppLink(WHATSAPP_MESSAGES.demo)}
                onClick={() => track(EVENTS.WHATSAPP_CLICKED, { origin: `ramo-${ramo.slug}` })}
                {...whatsappLinkProps}
              >
                <Icon name="whatsapp" size={18} />
                Falar no WhatsApp
              </a>
            </div>
          </div>

          <p className="also">
            Sua loja é de outro ramo? Veja{' '}
            {outros.map((item, index) => (
              <span key={item.slug}>
                {index > 0 ? (index === outros.length - 1 ? ' ou ' : ', ') : ''}
                <Link to={item.to}>{item.label.toLowerCase()}</Link>
              </span>
            ))}
            , ou <Link to="/sistema">conheça o sistema inteiro</Link>.
          </p>
        </div>
      </section>
    </>
  );
}
