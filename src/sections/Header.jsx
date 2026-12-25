import { useEffect, useId, useRef, useState } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import Icon from '../components/Icon.jsx';
import Logo from '../components/Logo.jsx';
import AccountButton from '../components/AccountButton.jsx';
import ThemeToggle from '../components/ThemeToggle.jsx';
import { WHATSAPP_MESSAGES } from '../data/company.js';
import { MAIN_NAV } from '../data/nav.js';
import { createWhatsAppLink, whatsappLinkProps } from '../utils/contact.js';
import { useScrolled } from '../hooks/useScrolled.js';
import { useBodyScrollLock } from '../hooks/useBodyScrollLock.js';
import { HEADER_SCROLL_OFFSET } from '../config/constants.js';

/** O menu completo cabe a partir daqui; abaixo disso entra o painel mobile. */
const NAV_QUERY = '(min-width: 1061px)';

const navClass = ({ isActive }) => `header__link${isActive ? ' is-active' : ''}`;

/** Item com submenu: botão que abre um painel (padrão "disclosure"), com teclado completo. */
function SubMenu({ item }) {
  const { pathname } = useLocation();
  const [open, setOpen] = useState(false);
  const wrapRef = useRef(null);
  const buttonRef = useRef(null);
  const closeTimer = useRef(0);
  const panelId = useId();
  const active = pathname.startsWith(item.to);

  const close = (returnFocus = false) => {
    setOpen(false);
    if (returnFocus) buttonRef.current?.focus();
  };

  useEffect(() => setOpen(false), [pathname]);

  /* Clique fora e foco que sai do menu fecham o painel. */
  useEffect(() => {
    if (!open) return undefined;
    const onPointer = (event) => {
      if (!wrapRef.current?.contains(event.target)) setOpen(false);
    };
    document.addEventListener('pointerdown', onPointer);
    return () => document.removeEventListener('pointerdown', onPointer);
  }, [open]);

  useEffect(() => () => clearTimeout(closeTimer.current), []);

  const onKeyDown = (event) => {
    if (event.key === 'Escape' && open) {
      event.stopPropagation();
      close(true);
    }
    if (event.key === 'ArrowDown' && event.target === buttonRef.current) {
      event.preventDefault();
      setOpen(true);
      requestAnimationFrame(() => wrapRef.current?.querySelector('.mega a')?.focus());
    }
  };

  const hoverIn = () => {
    clearTimeout(closeTimer.current);
    setOpen(true);
  };
  const hoverOut = () => {
    clearTimeout(closeTimer.current);
    closeTimer.current = window.setTimeout(() => setOpen(false), 140);
  };

  return (
    <li
      ref={wrapRef}
      className="header__item"
      onKeyDown={onKeyDown}
      onMouseEnter={hoverIn}
      onMouseLeave={hoverOut}
      onBlur={(event) => {
        if (!wrapRef.current?.contains(event.relatedTarget)) setOpen(false);
      }}
    >
      <button
        ref={buttonRef}
        type="button"
        className={`header__link header__link--button${active ? ' is-active' : ''}${open ? ' is-open' : ''}`}
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((value) => !value)}
      >
        {item.label}
        <svg viewBox="0 0 12 12" width="11" height="11" aria-hidden="true" className="header__caret">
          <path d="m2.5 4.5 3.5 3.5 3.5-3.5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>

      <div id={panelId} className={`mega${open ? ' is-open' : ''}`} inert={!open}>
        <ul className="mega__list">
          {item.items.map((sub) => (
            <li key={sub.to}>
              <Link className="mega__link" to={sub.to}>
                <span className="mega__title">{sub.label}</span>
                <span className="mega__hint">{sub.hint}</span>
              </Link>
            </li>
          ))}
        </ul>
        <Link className="mega__all" to={item.to}>
          {item.all}
          <Icon name="arrowRight" size={15} className="btn__icon" />
        </Link>
      </div>
    </li>
  );
}

export default function Header() {
  const { pathname } = useLocation();
  const [open, setOpen] = useState(false);
  /* Submenu aberto no painel mobile (o `to` do item); um por vez. */
  const [subOpen, setSubOpen] = useState('');
  const scrolled = useScrolled(HEADER_SCROLL_OFFSET);
  const panelRef = useRef(null);
  const panelId = useId();

  useBodyScrollLock(open);

  /* Trocar de página fecha o painel. */
  useEffect(() => {
    setOpen(false);
    setSubOpen('');
  }, [pathname]);

  useEffect(() => {
    if (!open) return undefined;
    const onKeyDown = (event) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [open]);

  useEffect(() => {
    const media = window.matchMedia(NAV_QUERY);
    const onChange = (event) => {
      if (event.matches) setOpen(false);
    };
    media.addEventListener('change', onChange);
    return () => media.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    if (panelRef.current) panelRef.current.inert = !open;
  }, [open]);

  const close = () => setOpen(false);

  return (
    <header className={`header${scrolled ? ' header--scrolled' : ''}`}>
      <div className="header__inner container">
        <Link className="header__brand" to="/" aria-label="TODAI: ir para o início">
          <Logo />
        </Link>

        <nav className="header__nav" aria-label="Navegação principal">
          <ul className="header__nav-list">
            {MAIN_NAV.map((item) =>
              item.items ? (
                <SubMenu key={item.to} item={item} />
              ) : item.hash ? (
                <li key={item.to}>
                  <Link className="header__link" to={item.to}>
                    {item.label}
                  </Link>
                </li>
              ) : (
                <li key={item.to}>
                  <NavLink className={navClass} to={item.to} end={item.end}>
                    {item.label}
                  </NavLink>
                </li>
              )
            )}
          </ul>
        </nav>

        <div className="header__actions">
          <ThemeToggle />
          <AccountButton className="header__cta" />
          <Link className="btn btn--primary btn--sm header__buy" to="/assinar">
            Assinar
          </Link>

          <button
            type="button"
            className="header__burger"
            onClick={() => setOpen((value) => !value)}
            aria-expanded={open}
            aria-controls={panelId}
            aria-label={open ? 'Fechar menu' : 'Abrir menu'}
          >
            <Icon name={open ? 'close' : 'menu'} size={22} />
          </button>
        </div>
      </div>

      {/* ---- Menu mobile ---- */}
      <div id={panelId} ref={panelRef} className={`mobile-menu${open ? ' is-open' : ''}`}>
        <nav className="mobile-menu__inner" aria-label="Navegação mobile">
          <ul className="mobile-menu__list">
            {MAIN_NAV.map((item, index) => (
              <li key={item.to} style={{ '--i': index }} className="mobile-menu__item">
                {item.items ? (
                  <>
                    <button
                      type="button"
                      className="mobile-menu__link mobile-menu__link--button"
                      aria-expanded={subOpen === item.to}
                      onClick={() => setSubOpen((value) => (value === item.to ? '' : item.to))}
                    >
                      <span>{item.label}</span>
                      <svg viewBox="0 0 12 12" width="13" height="13" aria-hidden="true" className="header__caret">
                        <path d="m2.5 4.5 3.5 3.5 3.5-3.5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
                      </svg>
                    </button>
                    <ul
                      className={`mobile-menu__sub${subOpen === item.to ? ' is-open' : ''}`}
                      style={{ '--linhas': item.items.length + 1 }}
                      inert={subOpen !== item.to}
                    >
                      <li>
                        <NavLink className="mobile-menu__sublink" to={item.to} end onClick={close}>
                          {item.all}
                        </NavLink>
                      </li>
                      {item.items.map((sub) => (
                        <li key={sub.to}>
                          <NavLink className="mobile-menu__sublink" to={sub.to} onClick={close}>
                            {sub.label}
                          </NavLink>
                        </li>
                      ))}
                    </ul>
                  </>
                ) : item.hash ? (
                  <Link className="mobile-menu__link" to={item.to} onClick={close}>
                    <span>{item.label}</span>
                  </Link>
                ) : (
                  <NavLink
                    className={({ isActive }) => `mobile-menu__link${isActive ? ' is-active' : ''}`}
                    to={item.to}
                    end={item.end}
                    onClick={close}
                  >
                    <span>{item.label}</span>
                  </NavLink>
                )}
              </li>
            ))}
          </ul>

          <div className="mobile-menu__actions">
            <Link className="btn btn--primary btn--block" to="/assinar" onClick={close}>
              Assinar o sistema
            </Link>
            <AccountButton className="btn--block" onNavigate={close} />
            <a
              className="btn btn--ghost btn--block"
              href={createWhatsAppLink(WHATSAPP_MESSAGES.default)}
              onClick={close}
              {...whatsappLinkProps}
            >
              <Icon name="whatsapp" size={18} />
              Falar no WhatsApp
            </a>
          </div>
        </nav>
      </div>

      <div className={`mobile-menu__scrim${open ? ' is-open' : ''}`} onClick={close} aria-hidden="true" />
    </header>
  );
}
