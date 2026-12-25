import { DEPOIMENTOS, depoimentosVisiveis } from '../data/depoimentos.js';

/** O que os clientes dizem. Sem depoimento autorizado (src/data/depoimentos.js), a seção não existe. */
export default function Depoimentos({ ramo = '', lista = DEPOIMENTOS }) {
  const itens = depoimentosVisiveis(lista, ramo);
  if (itens.length === 0) return null;

  return (
    <section className="section" aria-labelledby="depoimentos-title">
      <div className="container">
        <h2 className="section-head__title" id="depoimentos-title">
          O que os clientes dizem.
        </h2>
        <ul className="depoimentos">
          {itens.map((item) => (
            <li key={`${item.loja}-${item.nome}`}>
              <figure className="depoimento">
                <blockquote className="depoimento__texto">{item.texto}</blockquote>
                <figcaption className="depoimento__autor">
                  {item.foto ? <img src={item.foto} alt="" width="44" height="44" loading="lazy" decoding="async" /> : null}
                  <span>
                    <strong>{item.nome}</strong>
                    <span>{[item.cargo, item.loja, item.cidade].filter(Boolean).join(' · ')}</span>
                  </span>
                </figcaption>
              </figure>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
