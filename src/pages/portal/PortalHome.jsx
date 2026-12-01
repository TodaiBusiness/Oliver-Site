import { Link } from 'react-router-dom';
import { usePortal } from './PortalContext.jsx';
import PortalCatalog, { StoreHero } from './PortalCatalog.jsx';
import { PIcon } from './ui.jsx';
import { horariosEmLinhas } from './format.js';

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

/**
 * Entrada da loja. Loja que vende: o próprio cardápio (capa na cor da loja, categorias, itens).
 * Loja que só atende por agenda: capa e os atalhos para agendar.
 */
export default function PortalHome() {
  const { loja, signedIn, path } = usePortal();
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
        <p className="pv-hero__msg">Escolha o serviço, o profissional e o melhor horário pelo celular. O pagamento é feito na loja.</p>
        <div className="pv-hero__actions">
          {signedIn ? (
            <>
              <Link className="p-btn p-btn--onaccent p-btn--lg" to={path('agendar')}>
                <PIcon name="calendar" size={18} /> Agendar horário
              </Link>
              <Link className="p-btn p-btn--glass p-btn--lg" to={path('agendamentos')}>
                Meus agendamentos
              </Link>
            </>
          ) : (
            <>
              <Link className="p-btn p-btn--onaccent p-btn--lg" to={path('entrar')}>
                Entrar
              </Link>
              <Link className="p-btn p-btn--glass p-btn--lg" to={path('cadastro')}>
                Criar conta
              </Link>
            </>
          )}
        </div>
      </StoreHero>
      <InfoDaLoja loja={d} />
    </div>
  );
}
