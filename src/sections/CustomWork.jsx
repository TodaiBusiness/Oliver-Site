import { Link } from 'react-router-dom';
import Icon from '../components/Icon.jsx';
import { SERVICES } from '../data/services.js';
import { HOW_STEPS } from '../data/process.js';
import { EVENTS, track } from '../utils/analytics.js';

/** Home: os três serviços sob medida, os projetos e as cinco etapas, numa seção só. */
export default function CustomWork() {
  return (
    <section className="section" id="sob-medida" aria-labelledby="medida-title">
      <div className="container">
        <div className="section-head section-head--row">
          <h2 className="section-head__title" id="medida-title">
            Seu projeto, feito sob medida.
          </h2>
          <p className="section-head__text">
            Também criamos landing pages, sites e sistemas. Não sabe qual escolher?{' '}
            <Link className="inline-link" to="/servicos">
              Compare os três
            </Link>
            .
          </p>
        </div>

        <ul className="custom__grid">
          {SERVICES.map((service) => (
            <li key={service.slug}>
              <Link className="custom__card" to={service.to}>
                <span className="custom__name">{service.plural}</span>
                <span className="custom__text">{service.summary}</span>
                <span className="custom__go">
                  Ver detalhes
                  <Icon name="arrowRight" size={16} className="btn__icon" />
                </span>
              </Link>
            </li>
          ))}
        </ul>

        <div className="custom__actions">
          <Link className="btn btn--ghost" to="/projetos">
            Ver projetos que já fizemos
            <Icon name="arrowRight" size={17} className="btn__icon" />
          </Link>
          <Link
            className="btn btn--primary"
            to="/contato"
            onClick={() => track(EVENTS.HERO_CTA_CLICK, { cta: 'orcamento', origin: 'sob-medida' })}
          >
            Pedir orçamento
          </Link>
        </div>

        <div className="custom__steps-head">
          <h3 className="custom__steps-title">Do primeiro contato ao projeto no ar</h3>
          <Link className="inline-link" to="/como-funciona">
            Ver em detalhe
          </Link>
        </div>
        <ol className="custom__steps">
          {HOW_STEPS.map((step, index) => (
            <li key={step.title}>
              <span className="custom__num" aria-hidden="true">
                {index + 1}
              </span>
              <strong>{step.title}</strong>
              <span>{step.short}</span>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
