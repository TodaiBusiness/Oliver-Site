import { PIcon, ProductPhoto } from './ui.jsx';
import { brl, pesoTexto, qty, vendidoPorPeso } from './format.js';

/** Sugestões na janela do produto e no carrinho: uma linha curta por produto, com o + de um toque (ou a escolha, se houver o que escolher). */
export default function LeveTambem({ id, produtos, quantos = () => 0, onAdd }) {
  if (produtos.length === 0) return null;
  return (
    <section className="pv-leve" aria-labelledby={id}>
      <h3 className="pv-leve__titulo" id={id}>
        Leve também
      </h3>
      <ul className="pv-leve__lista">
        {produtos.map((p) => {
          const peso = vendidoPorPeso(p.unidade);
          const quanto = (n) => (peso ? pesoTexto(n) : qty(n));
          const step = p.multiplo || 1;
          const n = quantos(p);
          return (
            <li key={p.id} className="pv-leve__item">
              <ProductPhoto produto={p} />
              <div className="pv-leve__texto">
                <span className="pv-leve__nome">{p.nome}</span>
                <span className="pv-leve__preco">
                  {p.precoVaria ? 'a partir de ' : ''}
                  {brl(p.preco)}
                  {p.unidade && p.unidade !== 'un' ? ` /${p.unidade}` : ''}
                  <span className="pv-item__in" role="status">
                    {n > 0 ? ` ${quanto(n)} no carrinho` : ''}
                  </span>
                </span>
              </div>
              <button type="button" className="pv-add" onClick={(e) => onAdd(p, e.currentTarget)} aria-label={p.opcoes || p.montagem ? `Escolher ${p.nome}` : `Adicionar ${step === 1 ? '' : `${quanto(step)} de `}${p.nome} ao carrinho`}>
                <PIcon name="plus" size={20} />
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
