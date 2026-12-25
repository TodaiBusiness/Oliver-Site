import { forwardRef } from 'react';
import { Link } from 'react-router-dom';
import Icon from '../Icon.jsx';
import { createWhatsAppLink, whatsappLinkProps } from '../../utils/contact.js';
import { WHATSAPP_MESSAGES } from '../../data/company.js';

/** Assinatura desligada no servidor: nada de formulário, para ninguém digitar cartão à toa. */
const Unavailable = forwardRef(function Unavailable(_, headingRef) {
  return (
    <div className="sub-done">
      <h2 className="sub-done__title" tabIndex={-1} ref={headingRef}>A assinatura on-line por aqui está quase pronta.</h2>
      <p className="sub-done__lead">Enquanto isso, fale com a gente pelo WhatsApp que fazemos a sua assinatura.</p>
      <div className="sub-done__actions">
        <a className="btn btn--primary btn--lg" href={createWhatsAppLink(WHATSAPP_MESSAGES.subscribe)} {...whatsappLinkProps}>
          <Icon name="whatsapp" size={18} />
          Assinar pelo WhatsApp
        </a>
      </div>
      <p className="sub-done__note">
        Também dá para <Link className="inline-link" to="/comprar">comprar pelo Mercado Pago</Link>.
      </p>
    </div>
  );
});

export default Unavailable;
