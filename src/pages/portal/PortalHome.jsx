import { Link } from 'react-router-dom';
import { usePortal } from './PortalContext.jsx';
import PortalCatalog, { Banners, StoreHero } from './PortalCatalog.jsx';
import { ServicoTexto, useAgenda } from './PortalBooking.jsx';
import { PIcon } from './ui.jsx';
import { agruparPorCategoria, horariosEmLinhas } from './format.js';

/** Horários e formas de atender, no fim da página (fechado: abre ao tocar). */
function InfoDaLoja({ loja }) {
  const horarios = horariosEmLinhas(loja.horarios);
  if (!horarios.length) return null;
  return (
    <details className="pv-info">
      <summary>
        <PIcon name="clock" size={18} /> Horários de atendimento
      </summary>
      <ul className="p-list">
        {horarios.map((linha) => (
          <li key={linha}>{linha}</li>
        ))}
      </ul>
    </details>
  );
}

/** Serviços e preços à vista, sem conta. Tocar em um já abre o agendamento com ele marcado. */
function ServicosDaLoja() {
  const { path } = usePortal();
  const [agenda] = useAgenda();
  const servicos = agenda.data?.servicos ?? [];
  if (!servicos.length) return null;
  return (
    <section className="pv-servicos" aria-labelledby="pv-servicos-t">
      <h2 className="pv-h2" id="pv-servicos-t">
        Serviços e preços
      </h2>
      {agruparPorCategoria(servicos).map(([categoria, lista]) => (
        <div key={categoria} className="pv-servcat">
          {categoria ? <h3 className="pv-servcat__t">{categoria}</h3> : null}
          <ul className="pv-servicos__lista">
            {lista.map((sv) => (
              <li key={sv.id}>
                <Link className="pv-servicos__item" to={path('agendar')} state={{ servico: sv.id }}>
                  <ServicoTexto servico={sv} />
                  <PIcon name="chevron" size={18} />
                </Link>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </section>
  );
}

/**
 * Entrada da loja. Loja que vende: o próprio cardápio (capa na cor da loja, categorias, itens).
 * Loja que só atende por agenda: capa e os atalhos para agendar.
 */
export default function PortalHome() {
  const { loja, signedIn, path, aceitaConvidado } = usePortal();
  const d = loja.data;
  const soAgenda = Boolean(d.temAgenda) && !d.aceitaPedidos;

  if (!soAgenda) {
    return (
      <>
        <PortalCatalog />
        <InfoDaLoja loja={d} />
      </>
    );
  }

  return (
    <div className="pv-menu">
      <StoreHero loja={d}>
        <p className="pv-hero__msg">
          Escolha o serviço, o profissional e o melhor horário. {aceitaConvidado && !signedIn ? 'Não precisa criar conta e o' : 'O'} pagamento é feito na loja.
        </p>
        <div className="pv-hero__actions">
          <Link className="p-btn p-btn--primary p-btn--lg" to={path('agendar')}>
            <PIcon name="calendar" size={18} /> Agendar horário
          </Link>
          {signedIn ? (
            <Link className="p-btn p-btn--ghost p-btn--lg" to={path('agendamentos')}>
              Meus agendamentos
            </Link>
          ) : null}
        </div>
      </StoreHero>
      <Banners banners={d.pagina?.banners} />
      <ServicosDaLoja />
      <InfoDaLoja loja={d} />
    </div>
  );
}
