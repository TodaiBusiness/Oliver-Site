import { Link } from 'react-router-dom';
import Icon from '../components/Icon.jsx';
import ThemedShot from '../components/ThemedShot.jsx';
import { MORE_MODULES, TOUR } from '../data/product.js';

const screen = (id) => TOUR.find((item) => item.id === id);

/* Linha a mais no cartão de estoque: o pedido ao distribuidor sai pelo WhatsApp. */
const EXTRA_FACTS = { estoque: ['Pedido ao distribuidor pelo WhatsApp.'] };

/* A grade: telas reais em cartões de tamanhos diferentes. `span` é quantas
   das 6 colunas o cartão ocupa; `shot: false` deixa o cartão só com texto. */
const CARDS = [
  { id: 'comandas', span: 3 },
  { id: 'estoque', span: 3 },
  { app: true, span: 4 },
  { id: 'caixa', span: 2, shot: false },
  { id: 'painel', span: 3, facts: 1 },
  { id: 'financeiro', span: 3, facts: 2 },
];

/* "E mais": alguns módulos que existem de verdade (MORE_MODULES) e a balança. */
const MORE_PICK = ['Clientes', 'Fornecedores', 'Compras', 'Lotes e validade', 'Ponto', 'Permissões por perfil', 'Delivery'];
const MORE_LABEL = { Ponto: 'Ponto da equipe' };
const MORE = [
  ...MORE_MODULES.flatMap((group) => group.items)
    .filter((item) => MORE_PICK.includes(item))
    .map((item) => MORE_LABEL[item] ?? item),
  screen('balanca')?.title,
].filter(Boolean);

function ScreenCard({ id, span, shot = true, facts }) {
  const item = screen(id);
  const list = [...item.facts, ...(EXTRA_FACTS[id] ?? [])].slice(0, facts ?? undefined);
  return (
    <article className={`bento__card bento__card--${span}`}>
      <h3 className="bento__title">{item.title}</h3>
      <ul className="bento__facts">
        {list.map((fact) => (
          <li key={fact}>
            <Icon name="check" size={15} />
            {fact}
          </li>
        ))}
      </ul>
      {shot ? (
        <div className="bento__shot">
          <ThemedShot base={`/sistema/${id}`} alt={item.alt} />
        </div>
      ) : null}
    </article>
  );
}

function AppCard({ span }) {
  return (
    <article className={`bento__card bento__card--${span} bento__card--app`} id="app-equipe">
      <div className="bento__app-copy">
        <p className="bento__tag">App Todai Equipe</p>
        <h3 className="bento__title">O garçom atende pelo celular</h3>
        <ul className="bento__facts">
          <li>
            <Icon name="check" size={15} />
            Mesas, comandas e pedidos direto do celular.
          </li>
          <li>
            <Icon name="check" size={15} />
            O pedido sai na cozinha e aparece no caixa na hora.
          </li>
          <li>
            <Icon name="check" size={15} />
            Com a loja na nuvem, funciona no 4G, mesmo com o computador desligado.
          </li>
        </ul>
        <Link className="bento__app-link" to="/projetos">
          Ver o app funcionando
          <Icon name="arrowRight" size={16} className="btn__icon" />
        </Link>
      </div>
      <div className="bento__phones">
        <div className="bento__phone">
          <ThemedShot base="/celular/mesas" alt="Mapa de mesas no app Todai Equipe." width={540} height={1099} />
        </div>
        <div className="bento__phone">
          <ThemedShot
            base="/celular/comanda"
            alt="Comanda de uma mesa no app Todai Equipe, com o botão Enviar à cozinha."
            width={540}
            height={1099}
          />
        </div>
      </div>
    </article>
  );
}

/** Home: o que o TODAI faz, em telas reais, com o app Todai Equipe no meio. */
export default function SystemBento() {
  return (
    <section className="section" id="o-sistema" aria-labelledby="bento-title">
      <div className="container">
        <div className="section-head section-head--row">
          <h2 className="section-head__title" id="bento-title">
            Tudo que a loja precisa, num sistema só.
          </h2>
          <p className="section-head__text">Telas reais do TODAI, com dados de exemplo. Você liga só os módulos que usa.</p>
        </div>

        <div className="bento">
          {CARDS.map((card) =>
            card.app ? <AppCard key="app" span={card.span} /> : <ScreenCard key={card.id} {...card} />
          )}
        </div>

        <div className="bento__more">
          <span className="bento__more-label">E mais:</span>
          <ul className="bento__chips">
            {MORE.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
          <Link className="bento__all" to="/sistema">
            Ver todas as telas
            <Icon name="arrowRight" size={16} className="btn__icon" />
          </Link>
        </div>
      </div>
    </section>
  );
}
