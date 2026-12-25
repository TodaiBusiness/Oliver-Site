import { Link } from 'react-router-dom';
import { PLAN } from '../../shared/plan.js';
import PageHero from '../components/PageHero.jsx';
import Product from '../sections/Product.jsx';
import PorRamo from '../sections/PorRamo.jsx';
import Depoimentos from '../sections/Depoimentos.jsx';
import Pricing from '../sections/Pricing.jsx';
import { PRODUCT } from '../data/product.js';
import { EVENTS, track } from '../utils/analytics.js';

/** O produto TODAI: tour de telas, módulos, como começar e os ramos, depois o preço. */
export default function Sistema() {
  return (
    <>
      <PageHero
        title={`${PRODUCT.name}: estoque, caixa e vendas da sua loja num só sistema.`}
        lead={`Roda no ${PRODUCT.platform}. Você assina pelo site, a gente combina a instalação e a sua loja começa a vender.`}
      >
        <Link
          className="btn btn--primary btn--lg"
          to="/assinar"
          onClick={() => track(EVENTS.HERO_CTA_CLICK, { cta: 'assinar' })}
        >
          Assinar o {PLAN.name}
        </Link>
        <Link className="btn btn--ghost btn--lg" to="/sistema/pdv">
          Testar o PDV
        </Link>
        <Link className="btn btn--ghost btn--lg" to="/precos">
          Ver preços
        </Link>
      </PageHero>
      <Product />
      <PorRamo />
      <Depoimentos />
      <Pricing />
    </>
  );
}
