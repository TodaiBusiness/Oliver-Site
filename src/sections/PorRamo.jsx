import { Link } from 'react-router-dom';
import { RAMOS_NAV } from '../../shared/ramos.js';
import Icon from '../components/Icon.jsx';

/** Atalhos para as páginas do sistema por ramo de loja (home e /sistema). */
export default function PorRamo() {
  return (
    <section className="section section--stack" aria-labelledby="ramos-title">
      <div className="container">
        <div className="section-head section-head--row">
          <h2 className="section-head__title" id="ramos-title">
            Veja no seu ramo.
          </h2>
          <p className="section-head__text">O que muda no dia a dia, as funções certas e as dúvidas de cada tipo de loja.</p>
        </div>
        <ul className="custom__grid custom__grid--4">
          {RAMOS_NAV.map((ramo) => (
            <li key={ramo.slug}>
              <Link className="custom__card" to={ramo.to}>
                <span className="custom__name">{ramo.label}</span>
                <span className="custom__text">{ramo.hint}</span>
                <span className="custom__go">
                  Ver como fica
                  <Icon name="arrowRight" size={16} className="btn__icon" />
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
